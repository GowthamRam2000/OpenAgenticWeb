function visible(element) {
    if (!element || !element.isConnected || !element.getClientRects().length ||
        element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const style = getComputedStyle(element);
    if (style.visibility !== 'visible') return false;
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
        const ancestorStyle = getComputedStyle(ancestor);
        if (ancestorStyle.display === 'none' || ancestorStyle.opacity === '0' ||
            ancestorStyle.contentVisibility === 'hidden') return false;
    }
    return true;
}

function visibleText(element) {
    return visible(element) ? (element.innerText || '').replace(/\s+/gu, ' ').trim() : '';
}

function denied(reason) {
    return {ok: false, reason};
}

function screenGuard() {
    const menus = document.querySelector('body > header > .menus-container');
    const account = menus?.querySelector(':scope > .dropdown > a.dropdown-menu');
    const bell = menus?.querySelector(':scope > .notification > a.js-modal-medium > i.fa-bell');
    if (visible(document.querySelector('.form-login')) || !visible(account) || !visible(bell?.parentElement)) {
        return denied('A signed-in application header is required.');
    }
    if (visible(document.querySelector('#modal-overlay'))) {
        return denied('Close the open dialog and try again.');
    }
    return null;
}

function dashboardOverview() {
    const content = document.querySelector('section.page > #main > #dashboard > .sidebar-content');
    const search = content?.querySelector(':scope > .filter-box > form.search[method="get"] input#form-search[type="text"][name="search"]');
    return visible(content) && visible(search) ? {content, search} : null;
}

function validArgs(args, allowedKeys) {
    return args !== null && typeof args === 'object' && !Array.isArray(args) &&
        Object.keys(args).every(key => allowedKeys.includes(key));
}

function searchText(value) {
    return typeof value === 'string' && value.length <= 300 && !/[\u0000-\u001f\u007f\u2028\u2029]/u.test(value);
}

function readDashboardProjects(content) {
    const projects = [];
    for (const row of content.querySelectorAll(':scope > .table-list > .table-list-row.table-border-left')) {
        const title = visibleText(row.querySelector(':scope > div > .table-list-title > a'));
        if (!title) continue;
        const columns = [];
        for (const label of row.querySelectorAll(':scope > .table-list-details > small')) {
            const column = visibleText(label);
            const count = label.previousElementSibling;
            const quantity = count?.matches('strong') ? visibleText(count).match(/\d+$/u) : null;
            if (column && quantity) columns.push({column, openTasks: Number(quantity[0])});
        }
        projects.push({title, columns});
    }
    return projects;
}

function readDashboardTaskGroups(content) {
    const groups = [];
    for (const header of content.querySelectorAll(':scope > .page-header')) {
        const project = visibleText(header.querySelector(':scope > h2[id^="project-tasks-"] > a'));
        const list = header.nextElementSibling;
        if (!project || !list?.matches('.table-list') || !visible(list)) continue;
        const tasks = Array.from(list.querySelectorAll(
            ':scope > .table-list-row > div > .table-list-title > a'
        ), visibleText).filter(Boolean);
        groups.push({project, tasks});
    }
    return groups;
}

export default [
    {
        name: 'dashboard_projects',
        description: 'Read the displayed projects and their open task counts by column on the dashboard overview.',
        inputSchema: {type: 'object', properties: {}, additionalProperties: false},
        execute: async (args) => {
            const blocked = screenGuard();
            if (blocked) return blocked;
            if (!validArgs(args, [])) return denied('Expected an empty input object.');
            const dashboard = dashboardOverview();
            if (!dashboard) return denied('Open the dashboard Overview first.');
            return {ok: true, projects: readDashboardProjects(dashboard.content)};
        }
    },
    {
        name: 'dashboard_task_groups',
        description: 'Read the task titles displayed under each project heading on the dashboard overview.',
        inputSchema: {type: 'object', properties: {}, additionalProperties: false},
        execute: async (args) => {
            const blocked = screenGuard();
            if (blocked) return blocked;
            if (!validArgs(args, [])) return denied('Expected an empty input object.');
            const dashboard = dashboardOverview();
            if (!dashboard) return denied('Open the dashboard Overview first.');
            return {ok: true, groups: readDashboardTaskGroups(dashboard.content)};
        }
    },
    {
        name: 'draft_dashboard_search',
        description: 'Fill the dashboard search box without submitting it, optionally using an expected value to replace or clear an existing draft.',
        inputSchema: {
            type: 'object',
            properties: {
                query: {type: 'string', maxLength: 300, description: 'Single-line draft; use an empty string to clear.'},
                expectedQuery: {type: 'string', maxLength: 300, description: 'Current field value, which defaults to empty.'}
            },
            additionalProperties: false,
            required: ['query']
        },
        execute: async (args) => {
            const blocked = screenGuard();
            if (blocked) return blocked;
            if (!validArgs(args, ['query', 'expectedQuery']) || !searchText(args.query) ||
                (Object.hasOwn(args, 'expectedQuery') && !searchText(args.expectedQuery))) {
                return denied('Supply single-line search text of at most 300 characters.');
            }
            const dashboard = dashboardOverview();
            if (!dashboard) return denied('Open the dashboard Overview first.');
            const {search} = dashboard;
            if (search.matches(':disabled') || search.readOnly) return denied('The search field is not editable.');
            if (search.value !== (args.expectedQuery ?? '')) {
                return denied('The search field does not match the expected text.');
            }
            search.value = args.query;
            return {ok: true, query: search.value, submitted: false};
        }
    },
    {
        name: 'board_task_titles',
        description: 'Read the task card titles currently visible on the open project board.',
        inputSchema: {type: 'object', properties: {}, additionalProperties: false},
        execute: async (args) => {
            const blocked = screenGuard();
            if (blocked) return blocked;
            if (!validArgs(args, [])) return denied('Expected an empty input object.');
            const board = document.querySelector('section.page > #main > #board-container > table#board');
            if (!visible(board)) return denied('Open an authorized project board with active columns first.');
            const tasks = [];
            for (const card of board.querySelectorAll('.board-task-list > .task-board')) {
                const links = card.querySelectorAll(
                    ':scope > .task-board-expanded > .task-board-title > a, :scope > .task-board-collapsed > a:not(.js-modal-large)'
                );
                const title = Array.from(links, visibleText).find(Boolean);
                if (title) tasks.push(title);
            }
            return {ok: true, tasks};
        }
    }
];
