const limit = 20;
const denied = (reason) => ({ ok: false, reason });

function visible(node) {
    if (!node?.isConnected || !node.getClientRects().length ||
        node.closest('[hidden], [inert], [aria-hidden="true"], .ui-helper-hidden-accessible')) return false;
    for (let parent = node; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === 'none' || style.visibility !== 'visible' ||
            style.opacity === '0' || style.contentVisibility === 'hidden') return false;
    }
    return true;
}

const all = (root, selector) => root ? Array.from(root.querySelectorAll(selector)).filter(visible) : [];
const one = (root, selector) => {
    const matches = all(root, selector);
    return matches.length === 1 ? matches[0] : null;
};
const text = (node) => node?.innerText.trim() ?? '';
const pathEnd = (url, pattern) => pattern.test(decodeURI(url.pathname).replace(/\/$/, ''));

function localUrl(raw) {
    if (!raw || raw.startsWith('#')) return null;
    try {
        const url = new URL(raw, document.baseURI);
        return url.origin === location.origin && ['http:', 'https:'].includes(url.protocol) &&
            !url.username && !url.password ? url : null;
    } catch {
        return null;
    }
}

function route(url, controller, action, pretty, id) {
    if (!url || url.hash) return false;
    if (url.searchParams.has('controller') || url.searchParams.has('action')) {
        const params = url.searchParams;
        const keys = id ? ['controller', 'action', id] : ['controller', 'action'];
        return params.get('controller') === controller && params.get('action') === action &&
            [...params.keys()].every((key) => keys.includes(key) && params.getAll(key).length === 1) &&
            (!id || (id === 'user_id' && !params.has(id)) || /^\d+$/.test(params.get(id) || ''));
    }
    return Boolean(pretty && !url.search && pathEnd(url, pretty));
}

const taskRoute = (url) => route(url, 'TaskViewController', 'show', /\/(?:task|t)\/\d+$/, 'task_id');
const boardRoute = (url) => route(url, 'BoardViewController', 'show', /\/(?:board|b)\/\d+$/, 'project_id');
const dashboardRoute = (url, action) => route(url, 'DashboardController', action,
    action === 'show' ? /\/dashboard(?:\/\d+)?$/ : new RegExp(`/dashboard/\\d+/${action}$`), 'user_id');

function record(anchor, matches) {
    const url = localUrl(anchor.getAttribute('href'));
    const title = text(anchor);
    return title && matches(url) ? { title, href: url.href } : null;
}

function rowTasks(root, selector) {
    return all(root, selector).slice(0, limit).flatMap((row) => {
        const entry = all(row, 'a[href]').map((anchor) => record(anchor, taskRoute)).find(Boolean);
        return entry ? [entry] : [];
    });
}

function dashboard() {
    return one(document, 'section.page #dashboard.sidebar-container');
}

function overview() {
    const panel = one(dashboard(), ':scope > .sidebar-content');
    return one(panel, ':scope > .filter-box > form.search[method="get"] input#form-search[name="search"][type="text"]') ? panel : null;
}

function numberedHeading(heading) {
    const match = text(heading).match(/\(([0-9][0-9.,\s]*)\)\s*$/);
    return match ? Number(match[1].replace(/[^0-9]/g, '')) : null;
}

function assigned(action) {
    const panel = one(dashboard(), ':scope > .sidebar-content');
    const heading = one(panel, ':scope > .page-header > h2');
    const anchor = one(heading, ':scope > a[href]');
    const total = numberedHeading(heading);
    if (!anchor || !record(anchor, (url) => dashboardRoute(url, action)) || total === null) return wrongScreen();
    return { ok: true, total, tasks: rowTasks(panel, ':scope > .table-list > .table-list-row') };
}

function wrongScreen() {
    return denied('Open the matching screen or authorized form first.');
}

function authenticated() {
    return Boolean(one(document, 'body > header .menus-container .dropdown > a.dropdown-menu > .avatar-inline') ||
        one(document, 'body > header .menus-container .dropdown > a.dropdown-menu .avatar-inline'));
}

function edit(field, args) {
    if (!field || field.readOnly || field.matches(':disabled') || field.form !== field.closest('form')) return wrongScreen();
    if (field.maxLength >= 0 && args.value.length > field.maxLength) return denied('Text exceeds the field limit.');
    if (field.value !== '' && (!Object.hasOwn(args, 'expectedValue') || field.value !== args.expectedValue)) {
        return denied('The field already contains different text.');
    }
    if (Object.hasOwn(args, 'expectedValue') && field.value !== args.expectedValue) return denied('The field changed.');
    field.value = args.value;
    return { ok: true, drafted: true };
}

function creation(args, controller, selector, id, check = () => true) {
    const modal = one(document, '#modal-box #modal-content');
    const form = one(modal, `${selector}[method="post"]`);
    const heading = one(modal, '.page-header > h2');
    if (!form || !text(heading) || !route(localUrl(form.getAttribute('action')), controller, 'save', null, id) ||
        !one(form, 'button[type="submit"], input[type="submit"], button:not([type])') || !check(form, heading)) return wrongScreen();
    return edit(one(form, controller === 'TaskCreationController' ?
        'input#form-title[name="title"][type="text"]' : 'input#form-name[name="name"][type="text"]'), args);
}

function tool(name, description, run, draft = false) {
    return {
        name,
        description,
        inputSchema: {
            type: 'object',
            properties: draft ? {
                value: { type: 'string', maxLength: 191 },
                expectedValue: { type: 'string' }
            } : {},
            additionalProperties: false,
            ...(draft ? { required: ['value'] } : {})
        },
        execute: async (args = {}) => {
            try {
                if (!authenticated()) return denied('A visible signed-in account header is required.');
                if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some((key) =>
                    !draft || !['value', 'expectedValue'].includes(key)) || (draft &&
                    (!Object.hasOwn(args, 'value') || typeof args.value !== 'string' || args.value.length > 191 ||
                    /[\u0000-\u001f\u007f]/.test(args.value) ||
                    (Object.hasOwn(args, 'expectedValue') && typeof args.expectedValue !== 'string')))) {
                    return denied('Invalid input.');
                }
                if (!name.startsWith('draft_task_') && !name.startsWith('draft_project_') &&
                    !name.startsWith('draft_group_') && all(document, '#modal-box').length) return wrongScreen();
                return run(args);
            } catch {
                return denied('The visible page could not be verified.');
            }
        }
    };
}

export default [
    tool('overview_project_totals', 'Read the visible open-task counts by project and column on the dashboard overview.', () => {
        const panel = overview();
        if (!panel) return wrongScreen();
        const rows = all(panel, ':scope > .table-list > .table-list-row.table-border-left');
        return { ok: true, projects: rows.slice(0, limit).flatMap((row) => {
            const anchor = one(row, '.table-list-title > a[href]');
            const project = anchor && record(anchor, boardRoute);
            if (!project) return [];
            const columns = all(row, '.table-list-details > strong').slice(0, limit).flatMap((node) => {
                const label = node.nextElementSibling;
                const count = Array.from(node.childNodes).filter((child) => child.nodeType === 3)
                    .map((child) => child.nodeValue).join('').trim();
                return label?.matches('small') && visible(label) && /^\d+$/.test(count) ?
                    [{ title: text(label), openTasks: Number(count) }] : [];
            });
            return [{ ...project, columns }];
        }) };
    }),
    tool('overview_grouped_assignments', 'Read the visible assigned task records grouped by project on the dashboard overview.', () => {
        const panel = overview();
        if (!panel) return wrongScreen();
        const groups = all(panel, '.page-header > h2[id^="project-tasks-"]');
        return { ok: true, projects: groups.slice(0, 10).flatMap((heading) => {
            const anchor = one(heading, ':scope > a[href]');
            const project = anchor && record(anchor, boardRoute);
            const list = heading.parentElement.nextElementSibling;
            return project && list?.matches('.table-list') && visible(list) ?
                [{ ...project, tasks: rowTasks(list, ':scope > .table-list-row').slice(0, 10) }] : [];
        }) };
    }),
    tool('board_task_records', 'Read the visible task titles and detail links on the private project board.', () => {
        const board = one(document, 'section.page #board-container > #board');
        const url = localUrl(location.href);
        const privateBoard = board && Array.from(board.classList).some((name) => /^board-project-\d+$/.test(name));
        const filtered = url && (/\/board\/\d+\/search\/.+$/.test(url.pathname) ||
            (url.searchParams.has('search') && url.searchParams.getAll('search').length === 1 && (() => {
                url.searchParams.delete('search');
                return boardRoute(url);
            })()));
        return privateBoard && (boardRoute(url) || filtered) ?
            { ok: true, tasks: rowTasks(board, '.task-board') } : wrongScreen();
    }),
    tool('dashboard_sidebar_links', 'Inspect the visible dashboard sidebar destinations without navigating.', () => {
        const sidebar = one(dashboard(), ':scope > .sidebar');
        if (!sidebar) return wrongScreen();
        const links = all(sidebar, 'a[href]').flatMap((anchor) => {
            const entry = record(anchor, (url) => ['show', 'projects', 'tasks', 'subtasks']
                .some((action) => dashboardRoute(url, action)));
            return entry ? [entry] : [];
        });
        return links.length ? { ok: true, links: links.slice(0, limit) } : wrongScreen();
    }),
    tool('task_record_detail', 'Read the visible title and record link on the task detail screen.', () => {
        const url = localUrl(location.href);
        const panel = one(document, 'section.page #task-view.sidebar-container > .sidebar-content');
        const heading = one(panel, '.task-summary-title') || one(panel, '#task-summary h2');
        return taskRoute(url) && text(heading) ? { ok: true, title: text(heading), href: url.href } : wrongScreen();
    }),
    tool('assigned_task_list', 'Read the total and visible task records on the My tasks screen.', () => assigned('tasks')),
    tool('assigned_subtask_list', 'Read the assigned subtask total and parent task links on the My subtasks screen.', () => assigned('subtasks')),
    tool('draft_dashboard_search', 'Prepare search text on the dashboard overview without running the search.', (args) => {
        const form = one(overview(), ':scope > .filter-box > form.search[method="get"]');
        return edit(one(form, 'input#form-search[name="search"][type="text"]'), args);
    }, true),
    tool('draft_task_title', 'Prepare a title in the open New task form without saving.', (args) =>
        creation(args, 'TaskCreationController', 'form', 'project_id', (form) =>
            Boolean(one(form, '.task-form-container .task-form-main-column'))), true),
    tool('draft_project_name', 'Prepare a name in the open dashboard team-project form without saving.', (args) =>
        creation(args, 'ProjectCreationController', 'form#project-creation-form', undefined, (form, heading) => {
            if (!dashboard() || !one(form, 'input#form-identifier[name="identifier"][type="text"]')) return false;
            return all(document, 'section.page #main > .page-header a[href]').some((anchor) =>
                route(localUrl(anchor.getAttribute('href')), 'ProjectCreationController', 'create', null) &&
                text(anchor) === text(heading));
        }), true),
    tool('draft_group_name', 'Prepare a name in the open New group form without saving.', (args) =>
        creation(args, 'GroupCreationController', 'form', undefined, (form) =>
            form.getAttribute('autocomplete') === 'off'), true)
];
