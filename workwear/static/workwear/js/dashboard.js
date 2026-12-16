// ============================================================
// ========== DASHBOARD =======================================
// ============================================================

// ---------- CSRF ----------
function getCsrfToken() {
    const name = 'csrftoken';
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i].trim();
            if (cookie.substring(0, name.length + 1) === (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
}

class Dashboard {
    constructor() {
        this.chart = null;
        this.allWorkwearItems = [];  // кэш для фильтрации
        this.allOtherItems = [];     // кэш для фильтрации
        this.init();
    }

    async init() {
        this.bindEvents();
        await this.loadStats();
        await this.loadExpiringEmployees();
        await this.loadAllWorkwear();
        await this.loadAllOtherItems();
    }

    // ============================================================
    // ========== СТАТИСТИКА ======================================
    // ============================================================
    async loadStats() {
        try {
            const response = await fetch('/workwear/api/dashboard/stats/');
            const stats = await response.json();

            document.getElementById('totalEmployees').textContent = stats.total_employees || 0;
            document.getElementById('totalWorkwear').textContent = stats.total_workwear || 0;
            document.getElementById('expiringItems').textContent = stats.expiring_items || 0;
            document.getElementById('expiredItems').textContent = stats.expired_items || 0;

            this.createChart(stats);
        } catch (error) {
            console.error('❌ Error loading stats:', error);
        }
    }

    createChart(stats) {
        const ctx = document.getElementById('statusChart').getContext('2d');

        if (this.chart) this.chart.destroy();

        this.chart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Активные', 'Истекает срок', 'Просрочены'],
                datasets: [{
                    data: [
                        (stats.total_workwear || 0) - (stats.expiring_items || 0) - (stats.expired_items || 0),
                        stats.expiring_items || 0,
                        stats.expired_items || 0
                    ],
                    backgroundColor: ['#27ae60', '#f39c12', '#e74c3c'],
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                plugins: { legend: { position: 'bottom' } }
            }
        });
    }

    // ============================================================
    // ========== СПИСОК ИСТЕКАЮЩИХ ==============================
    // ============================================================
    async loadExpiringEmployees() {
        try {
            const response = await fetch('/workwear/api/expiring-items/');
            const items = await response.json();

            const container = document.getElementById('expiringEmployeesList');

            if (items.length === 0) {
                container.innerHTML = `
                    <div class="text-center text-success py-3">
                        <i class="fas fa-check-circle"></i> Все сотрудники в порядке
                    </div>
                `;
                return;
            }

            // Группировка по сотрудникам
            const employees = {};
            items.forEach(item => {
                if (!employees[item.employee]) {
                    employees[item.employee] = {
                        id: item.employee,
                        name: item.employee_name,
                        items: []
                    };
                }
                employees[item.employee].items.push(item);
            });

            let html = '<div class="expiring-list">';

            Object.values(employees).forEach(emp => {
                const days = Math.min(...emp.items.map(i => i.days_until_expiration));
                const allOrdered = emp.items.every(i => i.is_ordered);
                const someOrdered = emp.items.some(i => i.is_ordered);

                // Цвет по срочности
                let urgencyClass = 'urgency-low';
                let urgencyColor = '#17a2b8';
                if (days <= 7) {
                    urgencyClass = 'urgency-high';
                    urgencyColor = '#dc3545';
                } else if (days <= 14) {
                    urgencyClass = 'urgency-medium';
                    urgencyColor = '#ffc107';
                }

                // Бейдж статуса заказа
                let orderBadge = '';
                if (allOrdered) {
                    orderBadge = `<span class="order-badge order-done">
                        <i class="fas fa-check-circle"></i> Всё заказано
                    </span>`;
                } else if (someOrdered) {
                    const cnt = emp.items.filter(i => i.is_ordered).length;
                    orderBadge = `<span class="order-badge order-partial">
                        <i class="fas fa-shopping-cart"></i> ${cnt}/${emp.items.length} заказано
                    </span>`;
                }

                html += `
                    <div class="expiring-card ${urgencyClass} ${allOrdered ? 'is-ordered' : ''}">
                        <div class="expiring-card-header">
                            <div class="d-flex align-items-center flex-wrap gap-2">
                                <a href="/workwear/employees/${emp.id}/" class="employee-link">
                                    <i class="fas fa-user-circle"></i>
                                    ${emp.name}
                                </a>
                            </div>
                            <div class="days-left" style="color: ${urgencyColor};">
                                <i class="fas fa-clock"></i>
                                <strong>${days}</strong> дн.
                            </div>
                        </div>
                        <div class="expiring-card-items">
                            ${emp.items.map(item => {
                                const itemName = item.name_display || item.name || '';
                                const ordered = item.is_ordered;
                                return `
                                    <div class="item-chip ${ordered ? 'chip-ordered' : ''}"
                                         onclick="${ordered ? '' : `dashboard.orderItem(${item.id})`}"
                                         title="${ordered ? 'Заказано' : 'Нажмите, чтобы заказать'}">
                                        <span class="chip-name">${itemName}</span>
                                        <span class="chip-date">до ${item.expiration_date}</span>
                                        ${ordered ? '<i class="fas fa-check-circle chip-icon"></i>' : '<i class="fas fa-cart-plus chip-icon-hover"></i>'}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
            });

            html += '</div>';
            container.innerHTML = html;
        } catch (error) {
            console.error('❌ Error loading expiring employees:', error);
        }
    }

    // ============================================================
    // ========== ВСЯ СПЕЦОДЕЖДА ==================================
    // ============================================================
    async loadAllWorkwear() {
        try {
            const [expiringRes, expiredRes] = await Promise.all([
                fetch('/workwear/api/expiring-items/'),
                fetch('/workwear/api/expired-items/')
            ]);

            const expiring = await expiringRes.json();
            const expired = await expiredRes.json();

            this.allWorkwearItems = [...expiring, ...expired];

            // ✅ Сортировка: просроченные → истекающие, заказанные в конце
            this.allWorkwearItems.sort((a, b) => {
                if (a.is_ordered && !b.is_ordered) return 1;
                if (!a.is_ordered && b.is_ordered) return -1;
                if (a.status === 'expired' && b.status !== 'expired') return -1;
                if (a.status !== 'expired' && b.status === 'expired') return 1;
                return new Date(a.expiration_date) - new Date(b.expiration_date);
            });

            document.getElementById('workwearTabCount').textContent = this.allWorkwearItems.length;
            document.getElementById('workwearStatusFilter').value = '';

            this.populateAuthorFilter('workwearAuthorFilter', this.allWorkwearItems);
            this.renderAllWorkwear(this.allWorkwearItems);
        } catch (error) {
            console.error('❌ Error loading workwear:', error);
        }
    }

    renderAllWorkwear(items) {
        const tbody = document.getElementById('workwearTableBody');

        if (items.length === 0) {
            tbody.innerHTML = `
                <tr><td colspan="9" class="text-center py-3">
                    <i class="fas fa-check-circle fa-2x d-block mb-2 text-success"></i>
                    <span class="text-success fw-bold">Все в порядке!</span>
                    <div class="text-muted mt-1">Нет истекающих или просроченных записей</div>
                </td></tr>
            `;
            return;
        }

        let html = '';
        items.forEach(item => {
            const statusMap = {
                'expiring': { class: 'status-expiring', text: '⏰ Истекает' },
                'expiring_soon': { class: 'status-expiring', text: '⏰ Истекает' },
                'expired': { class: 'status-expired', text: '❌ Просрочена' }
            };
            const status = statusMap[item.status] || { class: 'status-expiring', text: item.status };
            const itemName = item.name_display || (item.name && item.name.name) || item.name || '';
            const days = item.days_until_expiration || 0;
            const isExpired = item.status === 'expired';

            let orderCellHtml = '';
            if (item.is_ordered) {
                orderCellHtml = `
                    <span class="badge bg-success" style="font-size: 13px; padding: 6px 12px;">
                        <i class="fas fa-check-circle"></i> Заказано
                    </span>
                `;
            } else {
                orderCellHtml = `
                    <button class="btn btn-sm btn-outline-primary"
                            onclick="dashboard.orderItem(${item.id})"
                            title="Отметить как заказано">
                        <i class="fas fa-shopping-cart"></i> Заказать
                    </button>
                `;
            }

            html += `
                <tr class="${isExpired ? 'table-danger' : 'table-warning'} ${item.is_ordered ? 'opacity-75' : ''}">
                    <td>
                        <a href="/workwear/employees/${item.employee}/" class="text-decoration-none">
                            ${item.employee_name}
                        </a>
                    </td>
                    <td>${itemName}</td>
                    <td>${item.category_name || '-'}</td>
                    <td>${item.size || '-'}</td>
                    <td>${item.issue_date}</td>
                    <td>
                        <strong>${item.expiration_date}</strong>
                        ${!isExpired && days > 0 ? `<br><small class="text-danger">осталось ${days} дн.</small>` : ''}
                        ${isExpired ? '<br><small class="text-danger fw-bold">ПРОСРОЧЕНО</small>' : ''}
                    </td>
                    <td><span class="status-badge ${status.class}">${status.text}</span></td>
                    <td>${orderCellHtml}</td>
                    <td><span class="badge bg-info">${item.created_by_name || 'Система'}</span></td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    // ============================================================
    // ========== ВСЕ ПРОЧИЕ ПРЕДМЕТЫ =============================
    // ============================================================
    async loadAllOtherItems() {
        try {
            const response = await fetch('/workwear/api/other-items/');
            const items = await response.json();

            this.allOtherItems = items;
            document.getElementById('otherTabCount').textContent = items.length;

            this.populateAuthorFilter('otherAuthorFilter', this.allOtherItems);
            this.renderAllOtherItems(this.allOtherItems);
        } catch (error) {
            console.error('❌ Error loading other items:', error);
            document.getElementById('otherTableBody').innerHTML = `
                <tr><td colspan="6" class="text-center text-danger py-3">
                    Ошибка загрузки данных
                </td></tr>
            `;
        }
    }

    renderAllOtherItems(items) {
        const tbody = document.getElementById('otherTableBody');

        if (items.length === 0) {
            tbody.innerHTML = `
                <tr><td colspan="6" class="text-center py-3 text-muted">
                    <i class="fas fa-box fa-2x d-block mb-2"></i>
                    Прочие предметы не найдены
                </td></tr>
            `;
            return;
        }

        let html = '';
        items.forEach(item => {
            html += `
                <tr>
                    <td>
                        <a href="/workwear/employees/${item.employee}/" class="text-decoration-none">
                            ${item.employee_name}
                        </a>
                    </td>
                    <td><strong>${item.name}</strong></td>
                    <td>${item.quantity}</td>
                    <td>${item.issue_date}</td>
                    <td>${item.notes || '-'}</td>
                    <td><span class="badge bg-info">${item.created_by_name || 'Система'}</span></td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    // ============================================================
    // ========== ЗАПОЛНЕНИЕ СЕЛЕКТА АВТОРОВ ======================
    // ============================================================
    populateAuthorFilter(selectId, items) {
        const select = document.getElementById(selectId);
        if (!select) return;

        const authors = new Set();
        items.forEach(item => {
            const name = (item.created_by_name || '').trim();
            if (name) authors.add(name);
        });

        const currentValue = select.value;

        select.innerHTML = '<option value="">Все авторы</option>';
        Array.from(authors).sort((a, b) => a.localeCompare(b, 'ru')).forEach(author => {
            const opt = document.createElement('option');
            opt.value = author;
            opt.textContent = author;
            select.appendChild(opt);
        });

        if (currentValue && authors.has(currentValue)) {
            select.value = currentValue;
        }
    }

    // ============================================================
    // ========== ЗАКАЗАТЬ ПРЕДМЕТ ================================
    // ============================================================
    async orderItem(id) {
        if (!confirm('Отметить предмет как заказанный?')) return;

        try {
            const response = await fetch(`/workwear/api/workwear-items/${id}/order/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken(),
                },
                credentials: 'include'
            });

            if (!response.ok) {
                throw new Error('Ошибка заказа');
            }

            const item = this.allWorkwearItems.find(i => i.id === id);
            if (item) item.is_ordered = true;

            this.filterWorkwear();  // перерисовать с учётом фильтров
            this.showNotification('✅ Отмечено как заказано', 'success');

        } catch (error) {
            console.error('❌ Ошибка:', error);
            alert('Ошибка при отметке заказа');
        }
    }

    // ============================================================
    // ========== УВЕДОМЛЕНИЕ =====================================
    // ============================================================
    showNotification(message, type = 'info') {
        const alert = document.createElement('div');
        alert.className = `alert alert-${type} alert-dismissible fade show position-fixed top-0 end-0 m-3`;
        alert.style.zIndex = '9999';
        alert.style.maxWidth = '350px';
        alert.innerHTML = `
            ${message}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        `;
        document.body.appendChild(alert);
        setTimeout(() => alert.remove(), 3000);
    }

    // ============================================================
    // ========== ФИЛЬТРАЦИЯ ======================================
    // ============================================================
    filterWorkwear() {
        const search = document.getElementById('workwearSearch').value.toLowerCase().trim();
        const status = document.getElementById('workwearStatusFilter').value;
        const author = document.getElementById('workwearAuthorFilter').value;

        let filtered = this.allWorkwearItems;

        if (search) {
            filtered = filtered.filter(item => {
                const empName = (item.employee_name || '').toLowerCase();
                const itemName = (item.name_display || item.name || '').toLowerCase();
                return empName.includes(search) || itemName.includes(search);
            });
        }

        if (status) {
            if (status === 'expiring') {
                filtered = filtered.filter(i => i.status === 'expiring' || i.status === 'expiring_soon');
            } else {
                filtered = filtered.filter(i => i.status === status);
            }
        }

        if (author) {
            filtered = filtered.filter(item =>
                (item.created_by_name || '').trim() === author
            );
        }

        // ✅ ИСПРАВЛЕНО: было рекурсивное filterWorkwear() — рендерим результат
        this.renderAllWorkwear(filtered);
    }

    filterOther() {
        const search = document.getElementById('otherSearch').value.toLowerCase().trim();
        const author = document.getElementById('otherAuthorFilter').value;

        let filtered = this.allOtherItems;

        if (search) {
            filtered = filtered.filter(item => {
                const empName = (item.employee_name || '').toLowerCase();
                const itemName = (item.name || '').toLowerCase();
                return empName.includes(search) || itemName.includes(search);
            });
        }

        if (author) {
            filtered = filtered.filter(item =>
                (item.created_by_name || '').trim() === author
            );
        }

        this.renderAllOtherItems(filtered);
    }

    resetWorkwearFilters() {
        document.getElementById('workwearSearch').value = '';
        document.getElementById('workwearStatusFilter').value = '';
        document.getElementById('workwearAuthorFilter').value = '';
        // ✅ ИСПРАВЛЕНО: было filterWorkwear() — рендерим все
        this.renderAllWorkwear(this.allWorkwearItems);
    }

    resetOtherFilters() {
        document.getElementById('otherSearch').value = '';
        document.getElementById('otherAuthorFilter').value = '';
        this.renderAllOtherItems(this.allOtherItems);
    }

    // ============================================================
    // ========== ОБРАБОТЧИКИ СОБЫТИЙ =============================
    // ============================================================
    bindEvents() {
        document.getElementById('workwearAuthorFilter')
            ?.addEventListener('change', () => this.filterWorkwear());
        document.getElementById('otherAuthorFilter')
            ?.addEventListener('change', () => this.filterOther());

        let workwearTimeout;
        document.getElementById('workwearSearch')?.addEventListener('input', () => {
            clearTimeout(workwearTimeout);
            workwearTimeout = setTimeout(() => this.filterWorkwear(), 250);
        });

        document.getElementById('workwearStatusFilter')
            ?.addEventListener('change', () => this.filterWorkwear());

        let otherTimeout;
        document.getElementById('otherSearch')?.addEventListener('input', () => {
            clearTimeout(otherTimeout);
            otherTimeout = setTimeout(() => this.filterOther(), 250);
        });
    }
}

// ============================================================
// ========== ИНИЦИАЛИЗАЦИЯ ===================================
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    // Глобально, чтобы onclick="..." из HTML мог обращаться
    window.dashboard = new Dashboard();

    // Глобальные обёртки для кнопок из HTML
    window.resetWorkwearFilters = () => window.dashboard.resetWorkwearFilters();
    window.resetOtherFilters = () => window.dashboard.resetOtherFilters();
});