/**
 * Thai Chuai Thai Plus 60/40 Web App Controller
 * Designed and Developed in June 2026
 */

document.addEventListener('DOMContentLoaded', () => {
    // ==========================================================================
    // State Management
    // ==========================================================================
    let transactions = [];
    let currentFilterMonth = 'all'; // 'all', '6', '7', '8', '9'
    let myChart = null;

    // Core Constants
    const DAILY_GOV_LIMIT = 200;
    const MONTHLY_GOV_LIMIT = 1000;
    const TOTAL_PROJECT_GOV_LIMIT = 4000;

    // Load from LocalStorage
    function loadState() {
        const stored = localStorage.getItem('thaijai_plus_transactions');
        if (stored) {
            try {
                transactions = JSON.parse(stored);
            } catch (e) {
                console.error("Error parsing stored transactions, resetting...", e);
                transactions = [];
            }
        } else {
            transactions = [];
        }
    }

    // Save to LocalStorage
    function saveState() {
        localStorage.setItem('thaijai_plus_transactions', JSON.stringify(transactions));
    }

    // ==========================================================================
    // Core Rules & Calculation Engine
    // ==========================================================================

    /**
     * Get total government subsidy spent on a specific date (excluding a specific transaction if editing)
     */
    function getGovSubsidySpentOnDate(dateStr, excludeId = null) {
        return transactions
            .filter(tx => tx.date === dateStr && tx.id !== excludeId)
            .reduce((sum, tx) => sum + tx.govContribution, 0);
    }

    /**
     * Get total government subsidy spent in a specific month (1-based index)
     */
    function getGovSubsidySpentInMonth(monthNum, excludeId = null) {
        return transactions
            .filter(tx => {
                if (tx.id === excludeId) return false;
                const d = new Date(tx.date);
                return (d.getMonth() + 1) === monthNum;
            })
            .reduce((sum, tx) => sum + tx.govContribution, 0);
    }

    /**
     * Core Calculations for Thai Chuai Thai Plus 60/40
     * Takes purchase price and date, returns government and user split with limits applied.
     */
    function calculateSplit(amount, dateStr, excludeId = null) {
        const amt = parseFloat(amount) || 0;
        if (amt <= 0) {
            return { gov: 0, user: 0, dailyRemaining: 200, monthlyRemaining: 1000, ratio: 0, status: 'zero' };
        }

        const date = new Date(dateStr);
        const month = date.getMonth() + 1; // 6, 7, 8, 9

        // 1. Ideal 60/40 split
        let govShare = amt * 0.60;
        let userShare = amt * 0.40;

        // 2. Check Daily Limit (Government maximum 200 Baht per day)
        const dailySpent = getGovSubsidySpentOnDate(dateStr, excludeId);
        const dailyRemaining = Math.max(0, DAILY_GOV_LIMIT - dailySpent);
        
        let cappedByDaily = false;
        if (govShare > dailyRemaining) {
            govShare = dailyRemaining;
            cappedByDaily = true;
        }

        // 3. Check Monthly Limit (Government maximum 1,000 Baht per month)
        const monthlySpent = getGovSubsidySpentInMonth(month, excludeId);
        const monthlyRemaining = Math.max(0, MONTHLY_GOV_LIMIT - monthlySpent);

        let cappedByMonthly = false;
        if (govShare > monthlyRemaining) {
            govShare = monthlyRemaining;
            cappedByMonthly = true;
            cappedByDaily = false; // Monthly limit takes precedence as ultimate hard stop
        }

        // Calculate final user share (pays their 40% + any portion capped/rejected by the government)
        const finalGov = parseFloat(govShare.toFixed(2));
        const finalUser = parseFloat((amt - finalGov).toFixed(2));

        let status = 'normal';
        if (finalGov === 0) {
            status = 'exhausted';
        } else if (cappedByMonthly) {
            status = 'monthly_capped';
        } else if (cappedByDaily) {
            status = 'daily_capped';
        } else if (Math.abs(amt - 333.33) < 0.1) {
            status = 'sweet_spot';
        }

        return {
            gov: finalGov,
            user: finalUser,
            dailyRemaining: parseFloat(dailyRemaining.toFixed(2)),
            monthlyRemaining: parseFloat(monthlyRemaining.toFixed(2)),
            status: status
        };
    }

    // ==========================================================================
    // UI Interactions & Dynamic Updates
    // ==========================================================================

    // DOM Elements
    const calcPriceInput = document.getElementById('calc-price');
    const calcDateInput = document.getElementById('calc-date');
    const priceSlider = document.getElementById('price-slider');

    const resultBarGov = document.getElementById('result-bar-gov');
    const resultBarUser = document.getElementById('result-bar-user');
    const calcGovAmount = document.getElementById('calc-gov-amount');
    const calcUserAmount = document.getElementById('calc-user-amount');
    const calcGovNote = document.getElementById('calc-gov-note');
    const calcUserNote = document.getElementById('calc-user-note');

    const calcStatusAlert = document.getElementById('calc-status-alert');
    const alertStatusTitle = document.getElementById('alert-status-title');
    const alertStatusDesc = document.getElementById('alert-status-desc');

    const totalGovSubsidyText = document.getElementById('total-gov-subsidy');
    const totalUserSpentText = document.getElementById('total-user-spent');
    const totalSpendingCombinedText = document.getElementById('total-spending-combined');
    const totalForfeitedText = document.getElementById('total-forfeited');
    const overallProgressBar = document.getElementById('overall-progress');

    const btnAddSim = document.getElementById('btn-add-sim');
    const btnClearAll = document.getElementById('btn-clear-all');
    const btnLoadDemo = document.getElementById('btn-load-demo');

    const inlineForm = document.getElementById('add-transaction-form');
    const txDescInput = document.getElementById('tx-desc');
    const txAmountInput = document.getElementById('tx-amount');
    const txDateInput = document.getElementById('tx-date');
    const txListBody = document.getElementById('tx-list-body');
    const filterButtons = document.querySelectorAll('.filter-btn');

    // Initialize Calculator Date to Current Date (or June 1, 2026 if today is different)
    function initDates() {
        const today = new Date();
        const year = today.getFullYear();
        
        // If we are in 2026 and between June and September, use today's date
        if (year === 2026 && today.getMonth() >= 5 && today.getMonth() <= 8) {
            const formatted = today.toISOString().split('T')[0];
            calcDateInput.value = formatted;
            txDateInput.value = formatted;
        } else {
            // Default to start of project: June 1, 2026
            calcDateInput.value = "2026-06-01";
            txDateInput.value = "2026-06-01";
        }
    }

    // Sync Slider & Number Input
    calcPriceInput.addEventListener('input', () => {
        const val = parseFloat(calcPriceInput.value) || 0;
        priceSlider.value = Math.min(val, 1000);
        updateCalculatorResults();
    });

    priceSlider.addEventListener('input', () => {
        calcPriceInput.value = priceSlider.value;
        updateCalculatorResults();
    });

    calcDateInput.addEventListener('change', () => {
        updateCalculatorResults();
    });

    /**
     * Update Calculator UI based on current inputs & system state
     */
    function updateCalculatorResults() {
        const price = parseFloat(calcPriceInput.value) || 0;
        const dateStr = calcDateInput.value;

        // Validation for Project Boundaries
        const inputDate = new Date(dateStr);
        const minDate = new Date('2026-06-01');
        const maxDate = new Date('2026-09-30');

        if (inputDate < minDate || inputDate > maxDate) {
            calcStatusAlert.className = 'alert-box danger';
            alertStatusTitle.textContent = 'วันที่อยู่นอกระยะเวลาโครงการ!';
            alertStatusDesc.textContent = 'โครงการไทยช่วยไทย พลัส 60/40 เริ่มตั้งแต่วันที่ 1 มิถุนายน ถึง 30 กันยายน 2569 เท่านั้น กรุณาปรับเปลี่ยนวันที่';
            
            calcGovAmount.textContent = "0.00";
            calcUserAmount.textContent = price.toFixed(2);
            resultBarGov.style.width = "0%";
            resultBarUser.style.width = "100%";
            return;
        }

        const result = calculateSplit(price, dateStr);

        // Update Text Amounts
        calcGovAmount.innerHTML = `${result.gov.toLocaleString('th-TH', {minimumFractionDigits: 2})} <span class="currency">บาท</span>`;
        calcUserAmount.innerHTML = `${result.user.toLocaleString('th-TH', {minimumFractionDigits: 2})} <span class="currency">บาท</span>`;

        // Update Visual Split Bar
        const total = result.gov + result.user;
        if (total > 0) {
            const govPercent = (result.gov / total) * 100;
            const userPercent = (result.user / total) * 100;
            resultBarGov.style.width = `${govPercent}%`;
            resultBarUser.style.width = `${userPercent}%`;
            
            resultBarGov.querySelector('.bar-label').textContent = govPercent > 15 ? `รัฐช่วย ${govPercent.toFixed(0)}%` : '';
            resultBarUser.querySelector('.bar-label').textContent = userPercent > 15 ? `จ่ายเอง ${userPercent.toFixed(0)}%` : '';
        } else {
            resultBarGov.style.width = "60%";
            resultBarUser.style.width = "40%";
            resultBarGov.querySelector('.bar-label').textContent = 'รัฐบาล 60%';
            resultBarUser.querySelector('.bar-label').textContent = 'จ่ายเอง 40%';
        }

        // Adjust Notes
        const pctNormal = ((result.gov / (price || 1)) * 100).toFixed(0);
        calcGovNote.textContent = `(รัฐช่วย ${pctNormal}% จากยอดสินค้ารวม)`;
        calcUserNote.textContent = `(ประชาชนจ่ายเอง ${((result.user / (price || 1)) * 100).toFixed(0)}%)`;

        // Manage Warnings & Status Alert Box
        calcStatusAlert.className = 'alert-box';
        
        switch (result.status) {
            case 'zero':
                calcStatusAlert.classList.add('info');
                alertStatusTitle.textContent = 'เริ่มการคำนวณสิทธิประโยชน์';
                alertStatusDesc.textContent = 'กรุณากรอกราคาสินค้าหรือเลื่อนแถบด้านบนเพื่อดูสัดส่วนการชำระเงินของรัฐบาล (60%) และประชาชน (40%)';
                break;
                
            case 'sweet_spot':
                calcStatusAlert.classList.add('info');
                alertStatusTitle.textContent = '✨ จุดคุ้มที่สุดรายวันพอดี! (Sweet Spot)';
                alertStatusDesc.textContent = `ยอดช้อป 333.33 บาท ช่วยให้คุณได้รับเงินช่วยเหลือเต็มขีดจำกัดสูงสุดรายวัน 200.00 บาทพอดี ทำให้ได้รับสิทธิประโยชน์อย่างสมบูรณ์แบบ`;
                break;
                
            case 'daily_capped':
                calcStatusAlert.classList.add('warning');
                alertStatusTitle.textContent = '⚠️ ชนเพดานวงเงินสนับสนุนรายวัน!';
                alertStatusDesc.textContent = `คุณช้อปเกินจุดคุ้มสุด (333.33 บาท) รัฐจะจ่ายช่วยสูงสุดเพียง ${DAILY_GOV_LIMIT} บาทต่อวันเท่านั้น ยอดส่วนต่างที่เหลืออีก ${(price - result.gov).toFixed(2)} บาท คุณต้องจ่ายเองทั้งหมด`;
                calcGovNote.textContent = `(ชนเพดานรายวันสูงสุด 200 บ.)`;
                break;

            case 'monthly_capped':
                calcStatusAlert.classList.add('warning');
                alertStatusTitle.textContent = '⚠️ ชนเพดานงบประมาณรายเดือนที่เหลืออยู่!';
                alertStatusDesc.textContent = `วงเงินช่วยเหลือจากรัฐสำหรับเดือนนี้คงเหลือเพียง ${result.monthlyRemaining.toFixed(2)} บาทเท่านั้น ยอดส่วนที่เกินนี้ ประชาชนจะต้องเป็นผู้ชำระเอง`;
                calcGovNote.textContent = `(จำกัดตามงบเดือนนี้คงเหลือ ${result.monthlyRemaining} บ.)`;
                break;
                
            case 'exhausted':
                calcStatusAlert.classList.add('danger');
                alertStatusTitle.textContent = '❌ งบประมาณสนับสนุนในเดือนนี้หมดแล้ว!';
                alertStatusDesc.textContent = `คุณได้รับสิทธิจากรัฐบาลเต็มโควต้า 1,000 บาทในเดือนนี้เรียบร้อยแล้ว ในการช้อปครั้งนี้ประชาชนต้องจ่ายเงินเองเต็มจำนวน 100%`;
                calcGovNote.textContent = `(งบเดือนนี้หมดโควต้า 1,000 บ.)`;
                break;
                
            case 'normal':
            default:
                calcStatusAlert.classList.add('info');
                const saving = (price * 0.6).toFixed(2);
                alertStatusTitle.textContent = 'คุ้มค่า! ได้ส่วนลด 60%';
                alertStatusDesc.textContent = `คุณสามารถช้อปรายการนี้ได้โดยจ่ายเพียง ${(price * 0.4).toFixed(2)} บาท และรับเงินสมทบจากรัฐบาลฟรี ${saving} บาท`;
                break;
        }
    }

    // ==========================================================================
    // State Summary Calculations (Dashboard Stats)
    // ==========================================================================

    function updateDashboardStats() {
        // 1. Total government subsidy spent
        const totalGov = transactions.reduce((sum, tx) => sum + tx.govContribution, 0);
        totalGovSubsidyText.innerHTML = `${totalGov.toLocaleString('th-TH', {minimumFractionDigits: 2})} <span class="unit">บาท</span>`;

        // Overall progress percentage
        const progressPct = (totalGov / TOTAL_PROJECT_GOV_LIMIT) * 100;
        overallProgressBar.style.width = `${Math.min(progressPct, 100)}%`;

        // 2. Total user spent
        const totalUser = transactions.reduce((sum, tx) => sum + tx.userContribution, 0);
        totalUserSpentText.innerHTML = `${totalUser.toLocaleString('th-TH', {minimumFractionDigits: 2})} <span class="unit">บาท</span>`;

        // Total Combined Spending (Gov + User)
        const totalCombined = totalGov + totalUser;
        totalSpendingCombinedText.textContent = `ยอดช้อปรวมสะสมในระบบ ${totalCombined.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท`;

        // 3. Forfeited Budget calculation
        // To find forfeited budget, we look at the months that are "completed".
        // A month is completed if we have transactions in a LATER month, OR if the selected calculator month is later,
        // or we can simply define completed months as any month prior to the "latest transaction month" in the system.
        let latestMonth = 6; // Defaults to June (month 6)
        if (transactions.length > 0) {
            transactions.forEach(tx => {
                const m = new Date(tx.date).getMonth() + 1;
                if (m > latestMonth) latestMonth = m;
            });
        }
        
        let totalForfeited = 0;
        // Check June, July, August, September
        for (let m = 6; m <= 9; m++) {
            // If the month is strictly before the latest transaction's month, it has finished.
            if (m < latestMonth) {
                const spent = getGovSubsidySpentInMonth(m);
                const lost = Math.max(0, MONTHLY_GOV_LIMIT - spent);
                totalForfeited += lost;
            }
        }
        totalForfeitedText.innerHTML = `${totalForfeited.toLocaleString('th-TH', {minimumFractionDigits: 2})} <span class="unit">บาท</span>`;

        // Update progress bars for individual months
        updateMonthlyProgressBar(6, 'june');
        updateMonthlyProgressBar(7, 'july');
        updateMonthlyProgressBar(8, 'august');
        updateMonthlyProgressBar(9, 'september');
    }

    function updateMonthlyProgressBar(monthNum, idPrefix) {
        const spent = getGovSubsidySpentInMonth(monthNum);
        const percent = (spent / MONTHLY_GOV_LIMIT) * 100;
        
        const fillEl = document.getElementById(`${idPrefix}-fill`);
        const textEl = document.getElementById(`${idPrefix}-percentage`);

        if (fillEl && textEl) {
            fillEl.style.width = `${Math.min(percent, 100)}%`;
            textEl.textContent = `รัฐช่วยแล้ว ${percent.toFixed(0)}% (${spent.toLocaleString('th-TH')} / 1,000 บาท)`;
        }
    }

    // ==========================================================================
    // Chart.js Visualization Integration
    // ==========================================================================

    function initOrUpdateChart() {
        // Safe check for Chart.js presence (handles offline/local file protocol sandboxing)
        if (typeof Chart === 'undefined') {
            console.warn("Chart.js is not loaded. Skipping chart rendering.");
            const container = document.querySelector('.chart-container-wrapper');
            if (container) {
                container.innerHTML = `
                    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #94a3b8; text-align: center; padding: 1rem; border: 1px dashed rgba(255, 255, 255, 0.1); border-radius: 16px; background: rgba(7, 11, 25, 0.45); box-sizing: border-box; width: 100%;">
                        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#f43f5e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 0.6rem; opacity: 0.85;">
                            <path d="M1 1l22 22M16 16v1a2 2 0 01-2 2H3a2 2 0 01-2-2V7a2 2 0 012-2h2M18 8h2a2 2 0 012 2v7M2 10h12M12 5v3M6 12v3M10 11v4"/>
                        </svg>
                        <h4 style="font-size: 0.9rem; font-weight: 600; color: #f8fafc; margin-bottom: 0.2rem;">เปิดการเชื่อมต่ออินเทอร์เน็ตเพื่อแสดงกราฟวิเคราะห์</h4>
                        <p style="font-size: 0.75rem; color: #94a3b8; max-width: 280px; line-height: 1.4;">(ระบบคำนวณ 60/40 และบันทึกบัญชียังคงทำงานได้สมบูรณ์แบบในโหมดออฟไลน์)</p>
                    </div>
                `;
            }
            return;
        }

        const govData = [
            getGovSubsidySpentInMonth(6), // June
            getGovSubsidySpentInMonth(7), // July
            getGovSubsidySpentInMonth(8), // August
            getGovSubsidySpentInMonth(9)  // September
        ];

        const userData = [
            transactions.filter(tx => new Date(tx.date).getMonth() + 1 === 6).reduce((sum, tx) => sum + tx.userContribution, 0),
            transactions.filter(tx => new Date(tx.date).getMonth() + 1 === 7).reduce((sum, tx) => sum + tx.userContribution, 0),
            transactions.filter(tx => new Date(tx.date).getMonth() + 1 === 8).reduce((sum, tx) => sum + tx.userContribution, 0),
            transactions.filter(tx => new Date(tx.date).getMonth() + 1 === 9).reduce((sum, tx) => sum + tx.userContribution, 0)
        ];

        const ctx = document.getElementById('monthlyBudgetChart').getContext('2d');

        if (myChart) {
            // Update existing chart
            myChart.data.datasets[0].data = govData;
            myChart.data.datasets[1].data = userData;
            myChart.update();
        } else {
            // Create new chart
            myChart = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: ['มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน'],
                    datasets: [
                        {
                            label: 'รัฐช่วยจ่าย (60%)',
                            data: govData,
                            backgroundColor: 'rgba(6, 182, 212, 0.75)',
                            borderColor: '#06b6d4',
                            borderWidth: 1.5,
                            borderRadius: 6,
                        },
                        {
                            label: 'ประชาชนจ่ายเอง (40%)',
                            data: userData,
                            backgroundColor: 'rgba(244, 63, 94, 0.75)',
                            borderColor: '#f43f5e',
                            borderWidth: 1.5,
                            borderRadius: 6,
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: {
                            grid: {
                                color: 'rgba(255, 255, 255, 0.05)'
                            },
                            ticks: {
                                color: '#94a3b8',
                                font: {
                                    family: 'Kanit'
                                }
                            }
                        },
                        y: {
                            grid: {
                                color: 'rgba(255, 255, 255, 0.05)'
                            },
                            ticks: {
                                color: '#94a3b8',
                                font: {
                                    family: 'Inter, Kanit'
                                },
                                callback: function(value) {
                                    return '฿' + value;
                                }
                            }
                        }
                    },
                    plugins: {
                        legend: {
                            position: 'top',
                            labels: {
                                color: '#f8fafc',
                                font: {
                                    family: 'Kanit',
                                    size: 11
                                }
                            }
                        },
                        tooltip: {
                            bodyFont: {
                                family: 'Kanit'
                            },
                            titleFont: {
                                family: 'Kanit'
                            },
                            callbacks: {
                                label: function(context) {
                                    let label = context.dataset.label || '';
                                    if (label) {
                                        label += ': ';
                                    }
                                    if (context.parsed.y !== null) {
                                        label += new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(context.parsed.y);
                                    }
                                    return label;
                                }
                            }
                        }
                    }
                }
            });
        }
    }

    // ==========================================================================
    // Transaction History Log management
    // ==========================================================================

    /**
     * Add simulated transaction to state
     */
    function addTransaction(desc, totalAmount, dateStr) {
        // 1. Calculate contribution split dynamically based on state at this point
        const split = calculateSplit(totalAmount, dateStr);

        const newTx = {
            id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
            description: desc.trim() || 'รายการสินค้าทั่วไป',
            amount: parseFloat(totalAmount),
            date: dateStr,
            govContribution: split.gov,
            userContribution: split.user
        };

        transactions.push(newTx);
        
        // Sort transactions by date descending, then ID descending
        transactions.sort((a, b) => new Date(b.date) - new Date(a.date));

        saveState();
        renderTransactionsList();
        updateDashboardStats();
        initOrUpdateChart();
        updateCalculatorResults();
    }

    /**
     * Delete transaction by ID
     */
    function deleteTransaction(id) {
        transactions = transactions.filter(tx => tx.id !== id);
        saveState();
        renderTransactionsList();
        updateDashboardStats();
        initOrUpdateChart();
        updateCalculatorResults();
    }

    /**
     * Render the table list of transactions
     */
    function renderTransactionsList() {
        txListBody.innerHTML = '';

        // Filter transactions by selected month
        const filtered = transactions.filter(tx => {
            if (currentFilterMonth === 'all') return true;
            const m = new Date(tx.date).getMonth() + 1;
            return m.toString() === currentFilterMonth;
        });

        if (filtered.length === 0) {
            txListBody.innerHTML = `
                <tr class="empty-row">
                    <td colspan="6" class="text-center">ไม่มีรายการใช้จ่ายจำลองในช่วงที่เลือก</td>
                </tr>
            `;
            return;
        }

        filtered.forEach(tx => {
            const tr = document.createElement('tr');
            
            // Format date to local Thai format (e.g., 01 มิ.ย. 69)
            const dateObj = new Date(tx.date);
            const monthsThaiShort = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
            const formattedDate = `${dateObj.getDate().toString().padStart(2, '0')} ${monthsThaiShort[dateObj.getMonth()]} ${dateObj.getFullYear().toString().substring(2)}`;

            tr.innerHTML = `
                <td>${formattedDate}</td>
                <td><strong>${escapeHtml(tx.description)}</strong></td>
                <td class="text-right">฿${tx.amount.toLocaleString('th-TH', {minimumFractionDigits: 2})}</td>
                <td class="text-right tx-gov-col">฿${tx.govContribution.toLocaleString('th-TH', {minimumFractionDigits: 2})}</td>
                <td class="text-right tx-user-col">฿${tx.userContribution.toLocaleString('th-TH', {minimumFractionDigits: 2})}</td>
                <td class="text-center">
                    <button class="btn-delete-tx" data-id="${tx.id}" title="ลบรายการนี้">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                    </button>
                </td>
            `;

            txListBody.appendChild(tr);
        });

        // Attach event listeners to delete buttons
        document.querySelectorAll('.btn-delete-tx').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = btn.getAttribute('data-id');
                deleteTransaction(id);
            });
        });
    }

    // Helper to escape HTML and prevent XSS
    function escapeHtml(str) {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // ==========================================================================
    // Event Listeners for controls & forms
    // ==========================================================================

    // Calculator Add Transaction Button
    btnAddSim.addEventListener('click', () => {
        const price = parseFloat(calcPriceInput.value) || 0;
        const dateStr = calcDateInput.value;

        if (price <= 0) {
            alert('กรุณากรอกราคาสินค้าที่มากกว่า 0 บาท');
            return;
        }

        // Add a beautiful custom name based on the price
        let desc = 'ช้อปสินค้าร้านถุงเงิน';
        if (price === 333.33 || price === 333) {
            desc = 'ช้อปจุดคุ้มสุดสูงสุด';
        } else if (price >= 500) {
            desc = 'ช้อปสินค้าชิ้นใหญ่';
        }

        addTransaction(desc, price, dateStr);
        
        // Show subtle notification or focus on history
        const historySection = document.getElementById('history-section');
        historySection.scrollIntoView({ behavior: 'smooth' });
    });

    // Custom Transaction Inline Form Submission
    inlineForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const desc = txDescInput.value;
        const amount = parseFloat(txAmountInput.value);
        const dateStr = txDateInput.value;

        if (amount <= 0) {
            alert('กรุณากรอกยอดซื้อที่มากกว่า 0 บาท');
            return;
        }

        addTransaction(desc, amount, dateStr);

        // Reset Form inputs (leave date as is for ease of consecutive entry)
        txDescInput.value = '';
        txAmountInput.value = '';
    });

    // Month filter buttons
    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilterMonth = btn.getAttribute('data-month');
            renderTransactionsList();
        });
    });

    // Clear all simulated data
    btnClearAll.addEventListener('click', () => {
        if (confirm('คุณต้องการลบข้อมูลจำลองและรายการธุรกรรมทั้งหมดหรือไม่?')) {
            transactions = [];
            saveState();
            renderTransactionsList();
            updateDashboardStats();
            initOrUpdateChart();
            updateCalculatorResults();
        }
    });

    // Load High-Quality Demo Data
    btnLoadDemo.addEventListener('click', () => {
        if (transactions.length > 0) {
            if (!confirm('การโหลดข้อมูลตัวอย่างจะเขียนทับข้อมูลที่คุณกรอกไว้ปัจจุบัน ยืนยันที่จะทำต่อหรือไม่?')) {
                return;
            }
        }

        // Generate the gorgeous mock set that showcases all specific edge cases
        // 1. Regular 60/40 split
        // 2. Daily cap limit (June 1 Groceries)
        // 3. Sweet-spot daily cap maximization (June 5 Moo-Kata)
        // 4. Monthly cap limit (June 25 Book)
        // 5. Post-monthly-exhaustion payment (June 28 Coffee)
        // 6. Next month reset (July 2 Haircut)
        transactions = [];

        // Add June 1 lunch (60/40 normal)
        transactions.push({
            id: 'demo-1',
            description: 'มื้อกลางวันและน้ำปั่นร้านส้มตำ',
            amount: 150,
            date: '2026-06-01',
            govContribution: 90,
            userContribution: 60
        });

        // Add June 1 groceries (capped by daily limit)
        // Daily spent so far: 90. Daily remaining: 110.
        // Ideal gov share for 400 is 240, but capped at 110. User pays 400 - 110 = 290.
        transactions.push({
            id: 'demo-2',
            description: 'ของใช้จำเป็น (สบู่ ยาสีพัน ผงซักฟอก)',
            amount: 400,
            date: '2026-06-01',
            govContribution: 110,
            userContribution: 290
        });

        // Add June 5 Sweet spot (333.33 -> Gov 200, User 133.33)
        transactions.push({
            id: 'demo-3',
            description: 'หมูกระทะบุฟเฟ่ต์ฉลองกับครอบครัว',
            amount: 333.33,
            date: '2026-06-05',
            govContribution: 200,
            userContribution: 133.33
        });

        // Add June 10 BTS train (Gov 60, User 40)
        transactions.push({
            id: 'demo-4',
            description: 'เติมเงินบัตรโดยสารรถไฟฟ้า BTS',
            amount: 100,
            date: '2026-06-10',
            govContribution: 60,
            userContribution: 40
        });

        // Add June 15 Capped (350 -> Gov 200, User 150)
        transactions.push({
            id: 'demo-5',
            description: 'ชุดยาสามัญประจำบ้านและวิตามินซี',
            amount: 350,
            date: '2026-06-15',
            govContribution: 200,
            userContribution: 150
        });

        // Add June 20 Capped (333.33 -> Gov 200, User 133.33)
        transactions.push({
            id: 'demo-6',
            description: 'พัดลมไอเย็นตั้งโต๊ะช่วยดับร้อน',
            amount: 333.33,
            date: '2026-06-20',
            govContribution: 200,
            userContribution: 133.33
        });

        // Current Gov spent in June: 90 + 110 + 200 + 60 + 200 + 200 = 860.
        // Monthly remaining: 140.
        // Add June 25 Book: 250 THB. Ideal Gov share: 150 THB.
        // But June's remaining monthly quota is 140.
        // So Gov pays 140. User pays 250 - 140 = 110.
        transactions.push({
            id: 'demo-7',
            description: 'หนังสือภาษาอังกฤษเพื่อการทำงาน',
            amount: 250,
            date: '2026-06-25',
            govContribution: 140,
            userContribution: 110
        });

        // Total June Gov spent is now exactly 1,000 THB.
        // Add June 28 Coffee: 100 THB. Gov pays 0 (Exhausted!), User pays 100.
        transactions.push({
            id: 'demo-8',
            description: 'กาแฟและขนมหวานร้านคาเฟ่ปากซอย',
            amount: 100,
            date: '2026-06-28',
            govContribution: 0,
            userContribution: 100
        });

        // Add July 2 haircut (Rollover month reset!).
        // Fresh start in July! Ideal Gov: 200, User: 133.33.
        transactions.push({
            id: 'demo-9',
            description: 'ตัดผมและบำรุงหนังศีรษะร้านบาร์เบอร์',
            amount: 333.33,
            date: '2026-07-02',
            govContribution: 200,
            userContribution: 133.33
        });

        // Sort descending
        transactions.sort((a, b) => new Date(b.date) - new Date(a.date));

        saveState();
        renderTransactionsList();
        updateDashboardStats();
        initOrUpdateChart();
        updateCalculatorResults();
    });

    // ==========================================================================
    // System Startup (Safely wrapped in try-catch to ensure perfect execution)
    // ==========================================================================
    try {
        initDates();
        loadState();
        renderTransactionsList();
        updateDashboardStats();
    } catch (e) {
        console.error("System startup state load error:", e);
    }

    try {
        initOrUpdateChart();
    } catch (e) {
        console.error("System startup chart error:", e);
    }

    try {
        updateCalculatorResults();
    } catch (e) {
        console.error("System startup calculator display error:", e);
    }
});
