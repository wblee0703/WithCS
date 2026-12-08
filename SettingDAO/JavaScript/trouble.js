/* ==========================================================================
   Trouble 이력 관리 전용 JavaScript
   - 모든 Trouble 관련 비즈니스 로직 및 이벤트 핸들링 관리
   - 모달 구조는 trouble.html에 하드코딩하여 사용
   ========================================================================== */

let allTroubles = [];
let currentTroubleFilter = { 
    site: 'ALL', 
    model: 'ALL', 
    equip: 'ALL', 
    keyword: '',
    dateType: 'year', 
    year: String(new Date().getFullYear()), 
    month: '', 
    startDate: '', 
    endDate: '' 
};
let showCompletedOnly = false; // [추가] 작성완료 필터 상태
let allEtcIssues = []; // [추가] 기타 이슈 목록
let troubleStatusFilter = ''; // [추가] 건수 카드 상태 필터: '' 전체 / '조치완료' / '조치중'
let currentTroubleTab = 'etc'; // [수정] 작성한 Trouble Report(기타 이슈 형식)만 표시
let currentTroubleImageBase64 = ''; // 사진 Base64 저장 변수

document.addEventListener('DOMContentLoaded', () => {
    // [추가] Home 화면: Trouble 상세 정보 창만 사용 (목록·필터 초기화 안 함)
    if (!isTroubleListPage()) {
        if (document.getElementById('trouble-detail-modal')) setupTroubleEvents();
        return;
    }
    if (window.isDataLoaded) {
        initTroublePage();
    } else {
        window.addEventListener('DataLoaded', initTroublePage);
    }
});

function isTroubleListPage() {
    return !!document.getElementById('trouble-etc-tbody'); // [수정] Trouble Report 목록
}

// [추가] 다른 화면(Home)에서 Trouble 상세 정보 창 열기
function openTroubleDetailById(id, source = 'etc') {
    // [수정] Trouble 이력은 모두 Trouble Report(기타 이슈 형식)로 관리
    return fetchEtcIssues().then(() => {
        const t = findTroubleItem(id, 'etc');
        if (!t) {
            alert('Trouble 이력을 찾을 수 없습니다. (삭제되었거나 다른 작업으로 옮겨졌을 수 있습니다.)');
            return;
        }
        openTroubleModal('edit', t.id, t.source);
    }).catch(err => {
        console.error(err);
        alert('Trouble 상세 정보를 불러오지 못했습니다.');
    });
}
window.openTroubleDetailById = openTroubleDetailById;

// [추가] 위드온 등록 장비 / 기타 이슈 목록에서 1건 찾기
function findTroubleItem(id, source) {
    const pool = source === 'etc' ? allEtcIssues : allTroubles;
    return pool.find(x => String(x.id) === String(id) && x.source === source);
}

// [추가] 기타 이슈 목록 불러오기
function fetchEtcIssues() {
    return fetch('/api/trouble/etc/list', { headers: { 'X-CSRFToken': getCookie('csrf_token') } })
        .then(res => res.json())
        .then(data => {
            if (data.status !== 'success') return;
            allEtcIssues = data.data || [];
            if (isTroubleListPage()) renderReportFilters('site'); // [추가] 사업장·모델·장비 필터 목록
            if (isTroubleListPage() && currentTroubleTab === 'etc') applyTroubleFilter();
            if (isTroubleListPage()) openTroubleFromQueryOnce(); // [추가] ?open= / ?work= 로 넘어온 경우
        })
        .catch(err => {
            console.error('Etc issue fetch error:', err);
            if (isTroubleListPage() && currentTroubleTab === 'etc') renderEtcIssueList([]);
        });
}

// [추가] 메뉴 전환: 위드온 등록 장비 / 기타 이슈
function setTroubleTab(tab) {
    currentTroubleTab = tab === 'etc' ? 'etc' : 'withon';
    const container = document.querySelector('.trouble-container');
    if (container) container.dataset.tab = currentTroubleTab;
    document.querySelectorAll('.trouble-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === currentTroubleTab));
    const searchInput = document.getElementById('trouble-search-input');
    if (searchInput) {
        searchInput.placeholder = currentTroubleTab === 'etc'
            ? '사업장, 모델, 설비명, ISSUE 증상 검색...'
            : '장비명, Trouble 내용 검색...';
    }
    localStorage.setItem('lastTroubleTab', currentTroubleTab);
    applyTroubleFilter();
}

function initTroubleTabs() {
    document.querySelectorAll('.trouble-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.dataset.tab !== currentTroubleTab) setTroubleTab(btn.dataset.tab);
        });
    });
    // [수정] 메뉴 구분 없이 Trouble Report 목록만 사용
    currentTroubleTab = 'etc';
    const container = document.querySelector('.trouble-container');
    if (container) container.dataset.tab = currentTroubleTab;
    document.querySelectorAll('.trouble-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === currentTroubleTab));
    const searchInput = document.getElementById('trouble-search-input');
    if (searchInput && currentTroubleTab === 'etc') searchInput.placeholder = '사업장, 모델, 설비명, ISSUE 증상 검색...';

    const addBtn = document.getElementById('btn-add-etc-issue');
    if (addBtn) addBtn.addEventListener('click', () => openTroubleModal('add', null, 'etc'));
}

// [추가] 기타 이슈 목록 그리기 (Trouble 상세 정보 시트 항목 위주)
// [추가] 기타 이슈 목록 열 정의 (PC 순서 / 모바일 순서)
const ETC_COLUMNS = {
    status:   { th: '상태', width: '70px' },
    occur:    { th: '이슈 발생일', width: '110px' },
    site:     { th: '사업장', width: '160px' },
    model:    { th: '모델명', width: '170px' },
    equip:    { th: '설비명', width: '170px' },
    det_sn:   { th: '검출기 Serial', width: '160px' },
    eq_sn:    { th: '설비 Serial', width: '160px' },
    issue:    { th: 'ISSUE 증상', width: '' },
    inspector:{ th: '점검자', width: '110px' },
    share:    { th: '공유', width: '60px' },
    updated:  { th: '최종 수정', width: '130px' }
};
const ETC_ORDER_PC = ['status', 'share', 'occur', 'site', 'model', 'equip', 'det_sn', 'eq_sn', 'issue', 'inspector', 'updated']; // [수정] 공유를 상태 옆으로
// [추가] 모바일: 상태 → 공유 → 이슈 발생일 → 이슈 내용 → 나머지
const ETC_ORDER_MOBILE = ['status', 'share', 'occur', 'issue', 'site', 'model', 'equip', 'det_sn', 'eq_sn', 'inspector', 'updated'];
const etcMobileQuery = window.matchMedia('(max-width: 950px)');
let lastEtcList = [];

function getEtcColumnOrder() {
    return etcMobileQuery.matches ? ETC_ORDER_MOBILE : ETC_ORDER_PC;
}

function renderEtcIssueHeader(order) {
    const table = document.getElementById('trouble-etc-table');
    if (!table) return;
    const colgroup = table.querySelector('colgroup');
    const headRow = table.querySelector('thead tr');
    if (colgroup) colgroup.innerHTML = order.map(k => ETC_COLUMNS[k].width ? `<col style="width: ${ETC_COLUMNS[k].width};">` : '<col>').join('');
    if (headRow) headRow.innerHTML = order.map(k => `<th>${ETC_COLUMNS[k].th}</th>`).join('');
}

function renderEtcIssueList(list) {
    const tbody = document.getElementById('trouble-etc-tbody');
    if (!tbody) return;
    lastEtcList = list || [];
    const order = getEtcColumnOrder();
    renderEtcIssueHeader(order);
    if (!lastEtcList.length) {
        tbody.innerHTML = `<tr><td colspan="${order.length}" class="list-empty-msg" style="padding:30px;">조건에 맞는 기타 이슈가 없습니다. [+ 이슈 추가]로 등록할 수 있습니다.</td></tr>`;
        return;
    }
    const firstLine = (v) => String(v || '').split('\n').map(s => s.trim()).filter(Boolean).join(' ');
    const center = (v, title) => `<td style="text-align: center;" title="${escapeHtml(title || '')}">${escapeHtml(v || '-')}</td>`;
    tbody.innerHTML = lastEtcList.map(t => {
        const sh = parseSheetData(t.sheet_data);
        const done = t.status === '조치완료' || t.status === '기록완료';
        const hasOccur = !!(t.occur_date && String(t.occur_date).trim() !== '' && t.occur_date !== '-');
        // [수정] 기타 이슈 상태는 완료 여부만: 조치중(주황) / 조치완료(녹색)
        // [수정] 작성중(등록 전, 빈 원) / 조치중(등록, 주황) / 조치완료([완료], 녹색)
        // [추가] 수정 중(30분 수정 시간 진행 중)이면 '수정' 글자로 표시
        const editUntil = Number(t.edit_until_ms || 0); // [수정] 서버 기준 (모든 계정에 같은 표시)
        const isEditing = !done && !!t.registered_at && editUntil > Date.now();
        const icon = isEditing
            ? '<span style="color: var(--c-blue, #58a6ff); font-size: 12px; font-weight: bold;" title="수정 중 (30분 수정 시간 진행 중)">수정</span>'
            : t.status === '작성중'
            ? '<span style="color: var(--c-text-muted); font-size: 16px;" title="작성중 (등록 전)">○</span>'
            : (done
                ? '<span style="color: var(--c-green); font-size: 16px;" title="조치완료">●</span>'
                : '<span style="color: var(--c-orange, #f0883e); font-size: 16px;" title="조치중">●</span>');
        const occur = hasOccur ? String(t.occur_date).replace('T', ' ').slice(0, 10) : '-';
        const issue = firstLine(t.situation) || '-';
        const site = String(sh.customer || '').trim() || '-'; // [수정] 사업장명만 (Site·Line 제외)
        const share = t.is_shared ? '<span style="color: var(--c-orange, #f0883e); font-weight: bold;" title="Home 이슈 공유 중">공유</span>' : '-';
        const updated = t.updated_at ? `${t.updated_at.slice(2)}${t.updated_by ? `<div style="font-size: 11px; color: var(--c-text-muted);">${escapeHtml(t.updated_by)}</div>` : ''}` : '-';
        const cells = {
            status: `<td style="text-align: center;">${icon}</td>`,
            occur: center(occur),
            site: center(site, site),
            model: center(sh.model, sh.model),
            equip: center(sh.equip_name, sh.equip_name),
            det_sn: center(sh.detector_serial, sh.detector_serial),
            eq_sn: center(sh.equip_serial, sh.equip_serial),
            issue: `<td class="etc-ellipsis" title="${escapeHtml(t.situation || '')}">${escapeHtml(issue)}</td>`,
            inspector: center(sh.inspector, sh.inspector),
            share: `<td style="text-align: center;">${share}</td>`,
            updated: `<td style="text-align: center; font-size: 12px;">${updated}</td>`
        };
        return `<tr data-id="${escapeHtml(t.id)}" style="cursor: pointer;">${order.map(k => cells[k]).join('')}</tr>`;
    }).join('');
    tbody.querySelectorAll('tr[data-id]').forEach(tr => {
        tr.addEventListener('click', () => openTroubleModal('edit', tr.dataset.id, 'etc'));
    });
}

// [추가] PC ↔ 모바일 화면 전환(회전 등) 시 열 순서 다시 그리기
if (etcMobileQuery.addEventListener) {
    etcMobileQuery.addEventListener('change', () => {
        if (document.getElementById('trouble-etc-tbody') && lastEtcList.length) renderEtcIssueList(lastEtcList);
        // [추가] 위드온 등록 장비 목록도 PC / 모바일 열 순서로 다시 그리기
        if (document.getElementById('trouble-tbody') && lastTroubleRenderList.length) renderTroubleList(lastTroubleRenderList);
    });
}

function initTroublePage() {
    setupTroubleEvents();
    initTroubleSearchableFilters(); // [추가] 사업장·모델·장비 드롭다운 검색 기능
    initTroubleTabs(); // [추가] 위드온 등록 장비 / 기타 이슈 메뉴
    
    const cachedFilter = localStorage.getItem('lastTroubleFilter');
    const cachedKeyword = localStorage.getItem('lastTroubleKeyword');
    const cachedList = sessionStorage.getItem('lastTroubleList');
    
    try {
        if (cachedFilter) {
            currentTroubleFilter = { ...currentTroubleFilter, ...JSON.parse(cachedFilter) };
        }
        // [수정] 진입 시 URL에 date 파라미터가 없을 때에만 "년도별(현재 연도)"로 초기화 강제 적용
        const currentYearStr = String(new Date().getFullYear());
        const params = new URLSearchParams(window.location.search);
        if (!params.get('date')) {
            currentTroubleFilter.dateType = 'year';
            currentTroubleFilter.year = currentYearStr;
            currentTroubleFilter.month = '';
            currentTroubleFilter.startDate = '';
            currentTroubleFilter.endDate = '';
        }
        // [수정] 화면에 들어올 때(작업 상세 정보에서 넘어온 경우 포함) 작성완료 필터는 항상 꺼진 상태로 시작
        showCompletedOnly = false;
        const btnToggleCompleted = document.getElementById('btn-toggle-completed-trouble');
        if (btnToggleCompleted) btnToggleCompleted.classList.remove('active');
        const searchInput = document.getElementById('trouble-search-input');
        if (searchInput && cachedKeyword) searchInput.value = cachedKeyword;

        // 날짜 필터 타입 셀렉트 박스 동기화
        const typeSelect = document.getElementById('trouble-date-filter-type');
        if (typeSelect && currentTroubleFilter.dateType) {
            typeSelect.value = currentTroubleFilter.dateType;
        }
    } catch (e) {
        console.error('Trouble filter restore error:', e);
    }

    initReportFilters(); // [추가] 사업장·모델·장비 필터
    // [수정] 비정기 작업 목록(위드온 등록 장비) 삭제 → Trouble Report 목록만 불러옴
    //  - ?open= / ?work= 는 목록을 받은 뒤 openTroubleFromQueryOnce()에서 처리
    fetchEtcIssues();
}

function restoreTroubleFilterUI() {
    try {
        const siteSel = document.getElementById('trouble-site-filter');
        if (siteSel) {
            ensureSelectOption(siteSel, currentTroubleFilter.site);
            siteSel.value = currentTroubleFilter.site;
        }
        renderTroubleModels(currentTroubleFilter.site);
        const modelSel = document.getElementById('trouble-model-filter');
        if (modelSel) {
            ensureSelectOption(modelSel, currentTroubleFilter.model);
            modelSel.value = currentTroubleFilter.model;
        }
        renderTroubleEquips(currentTroubleFilter.site, currentTroubleFilter.model);
        const equipSel = document.getElementById('trouble-equip-filter');
        if (equipSel) {
            ensureSelectOption(equipSel, currentTroubleFilter.equip);
            equipSel.value = currentTroubleFilter.equip;
        }
        refreshTroubleSearchableFilters(); // [추가] 검색 드롭다운 표시 갱신
    } catch (e) {
        console.error('restoreTroubleFilterUI error:', e);
    }
}

/* --------------------------------------------------------------------------
   [추가] 검색 가능한 드롭다운 (사업장 · 모델 · 장비 필터)
   - 원래 <select>는 숨겨서 값 보관·change 이벤트용으로 그대로 사용
   - 버튼을 누르면 검색 칸 + 목록이 열리고, 고르면 select 값을 바꾸고 change 이벤트 발생
   -------------------------------------------------------------------------- */
const troubleSearchableSelects = [];

function makeSearchableSelect(sel, placeholder) {
    if (!sel || sel.dataset.searchable) return null;
    sel.dataset.searchable = '1';

    const wrap = document.createElement('div');
    wrap.className = 'ss-wrap';
    wrap.dataset.for = sel.id;
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.classList.add('ss-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'input-dark ss-trigger';
    wrap.appendChild(trigger);

    const panel = document.createElement('div');
    panel.className = 'ss-panel';
    panel.innerHTML = `<input type="text" class="ss-search" placeholder="${escapeHtml(placeholder)}" autocomplete="off"><ul class="ss-list"></ul>`;
    wrap.appendChild(panel);
    const search = panel.querySelector('.ss-search');
    const list = panel.querySelector('.ss-list');

    const refresh = () => {
        const opt = sel.options[sel.selectedIndex];
        trigger.textContent = opt ? (opt.dataset.display || opt.textContent) : ''; // [추가] 선택 후 표시 글자 따로 지정 가능
        trigger.title = trigger.textContent;
    };

    const renderList = () => {
        const kw = search.value.trim().toLowerCase();
        const items = Array.from(sel.options).filter(o => !kw || o.value === 'ALL' || (o.dataset.search || o.textContent).toLowerCase().includes(kw));
        if (!items.length || (kw && items.every(o => o.value === 'ALL'))) {
            list.innerHTML = items.map(o => `<li class="ss-item" data-value="${escapeHtml(o.value)}">${escapeHtml(o.textContent)}</li>`).join('')
                + '<li class="ss-empty">검색 결과가 없습니다.</li>';
        } else {
            // [추가] 줄임표시(…)로 잘린 항목은 마우스를 올리면 전체 이름 표시
            list.innerHTML = items.map(o => `<li class="ss-item${o.value === sel.value ? ' selected' : ''}" data-value="${escapeHtml(o.value)}" title="${escapeHtml(o.textContent)}">${escapeHtml(o.textContent)}</li>`).join('');
        }
        const firstMatch = list.querySelector(kw ? '.ss-item:not([data-value="ALL"])' : '.ss-item.selected');
        list.querySelectorAll('.ss-item.active').forEach(li => li.classList.remove('active'));
        if (firstMatch) firstMatch.classList.add('active');
    };

    const close = () => {
        wrap.classList.remove('open');
    };

    const open = () => {
        troubleSearchableSelects.forEach(x => { if (x.wrap !== wrap) x.close(); });
        wrap.classList.add('open');
        search.value = '';
        renderList();
        const selected = list.querySelector('.ss-item.selected');
        if (selected) selected.scrollIntoView({ block: 'nearest' });
        search.focus();
    };

    const choose = (value) => {
        close();
        if (sel.value !== value) {
            sel.value = value;
            sel.dispatchEvent(new Event('change'));
        }
        refresh();
    };

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        if (wrap.classList.contains('open')) close(); else open();
    });
    panel.addEventListener('click', (e) => e.stopPropagation());
    search.addEventListener('input', renderList);
    search.addEventListener('keydown', (e) => {
        const items = Array.from(list.querySelectorAll('.ss-item'));
        let idx = items.findIndex(li => li.classList.contains('active'));
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!items.length) return;
            idx = e.key === 'ArrowDown' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
            items.forEach(li => li.classList.remove('active'));
            items[idx].classList.add('active');
            items[idx].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const target = items[idx] || items[0];
            if (target) choose(target.dataset.value);
        } else if (e.key === 'Escape') {
            close();
            trigger.focus();
        }
    });
    list.addEventListener('click', (e) => {
        const li = e.target.closest('.ss-item');
        if (li) choose(li.dataset.value);
    });

    // 목록(옵션)이 다시 그려지거나 값이 바뀌면 버튼 글자 갱신
    new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, characterData: true });
    sel.addEventListener('change', refresh);
    refresh();

    const api = { wrap, sel, refresh, close };
    troubleSearchableSelects.push(api);
    return api;
}

function initTroubleSearchableFilters() {
    makeSearchableSelect(document.getElementById('trouble-site-filter'), '사업장 검색...');
    makeSearchableSelect(document.getElementById('trouble-model-filter'), '모델 검색...');
    makeSearchableSelect(document.getElementById('trouble-equip-filter'), '장비명, 사업장, Serial 검색...');
    document.addEventListener('click', () => troubleSearchableSelects.forEach(x => x.close()));
}

function refreshTroubleSearchableFilters() {
    troubleSearchableSelects.forEach(x => x.refresh());
}

// 저장된 필터값(URL 파라미터 등)이 목록에 없으면 옵션을 추가해 선택 상태를 유지
function ensureSelectOption(sel, value) {
    if (!value || value === 'ALL') return;
    const exists = Array.from(sel.options).some(o => o.value === value);
    if (!exists) {
        const label = value.split('::')[0];
        sel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`);
    }
}

function checkQueryStringFilters() {
    const params = new URLSearchParams(window.location.search);
    const siteParam = params.get('site');
    const equipParam = params.get('equip');
    const dateParam = params.get('date');

    if (equipParam) {
        // [수정] 사업장 및 모델 필터는 'ALL'(전체)로 두고, 장비 필터만 해당 장비로 지정
        currentTroubleFilter.site = 'ALL';
        currentTroubleFilter.model = 'ALL';
        currentTroubleFilter.equip = equipParam;

        // [추가] date 파라미터가 유효하게 넘어오면 날짜 필터를 해당 작업 월(월별)로 자동 전환 선택
        if (dateParam) {
            currentTroubleFilter.dateType = 'month';
            const dateParts = dateParam.split('-');
            if (dateParts.length >= 2) {
                currentTroubleFilter.year = dateParts[0];
                currentTroubleFilter.month = dateParts[1];
            }
            
            const typeSelect = document.getElementById('trouble-date-filter-type');
            if (typeSelect) {
                typeSelect.value = 'month';
            }
            renderDateFilterInputs();
        }

        // 텍스트 검색창은 공백 유지
        const searchInput = document.getElementById('trouble-search-input');
        if (searchInput) {
            searchInput.value = '';
            currentTroubleFilter.keyword = '';
        }

        // 로컬스토리지 필터 동기화
        localStorage.setItem('lastTroubleFilter', JSON.stringify(currentTroubleFilter));
        localStorage.removeItem('lastTroubleKeyword'); // 검색어 캐시 제거

        // UI 새로고침 및 목록 필터 강제 적용
        restoreTroubleFilterUI();
        applyTroubleFilter();
    }
}

function getSiteGroup(siteName) {
    if (!siteName) return '기타사업장';
    const meta = JSON.parse(localStorage.getItem(`site_meta_${siteName}`));
    if (meta && meta.group) return meta.group;
    const firstWord = siteName.split(' ')[0];
    if (firstWord && firstWord.length <= 10) return firstWord;
    return '기타사업장';
}

function fetchTroubles() {
    return fetch('/api/trouble/list', { headers: { 'X-CSRFToken': getCookie('csrf_token') } })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                allTroubles = data.data || [];
                if (!isTroubleListPage()) return; // [추가] Home 등 다른 화면에서는 데이터만 갱신
                sessionStorage.setItem('lastTroubleList', JSON.stringify(allTroubles));
                checkQueryStringFilters();
                applyTroubleFilter();
                openTroubleFromQueryOnce(); // [추가] Home 'Trouble 이슈 공유'에서 넘어오면 해당 상세 정보 바로 열기
            }
        })
        .catch(err => {
            console.error('Trouble fetch error:', err);
            renderTroubleList([]);
        });
}

function renderTroubleSites() {
    const siteSel = document.getElementById('trouble-site-filter');
    const deviceData = JSON.parse(localStorage.getItem('device_data')) || {};

    // 사업장들의 구분을 중복 없이 수집 (표준 그룹 기본 포함)
    const order = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
    const groups = new Set(order);
    Object.keys(deviceData).forEach(site => {
        if (site !== 'models' && site !== 'details') {
            groups.add(getSiteGroup(site));
        }
    });

    const sortedGroups = Array.from(groups).sort((a, b) => {
        const idxA = order.indexOf(a);
        const idxB = order.indexOf(b);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.localeCompare(b);
    });

    let html = `<option value="ALL">전체 사업장</option>`;
    sortedGroups.forEach(g => {
        html += `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`;
    });
    siteSel.innerHTML = html;

    if (!siteSel.dataset.bound) {
        siteSel.dataset.bound = '1';
        siteSel.addEventListener('change', () => {
            currentTroubleFilter.site = siteSel.value; // 구분값이 담김 (예: 'SEC')
            currentTroubleFilter.model = 'ALL';
            currentTroubleFilter.equip = 'ALL';

            renderTroubleModels(currentTroubleFilter.site);
            applyTroubleFilter();
        });
    }

    renderTroubleModels('ALL');
}

function renderTroubleModels(siteGroup) {
    const modelSel = document.getElementById('trouble-model-filter');
    const deviceData = JSON.parse(localStorage.getItem('device_data')) || {};
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    let equips = [];
    Object.keys(deviceData).forEach(s => {
        if (s !== 'models' && s !== 'details') {
            // 사업장 구분이 siteGroup과 일치하거나 siteGroup이 'ALL' 인 경우의 장비 수집
            if (siteGroup === 'ALL' || getSiteGroup(s) === siteGroup) {
                deviceData[s].forEach(e => equips.push(e));
            }
        }
    });

    const modelSet = new Set();
    equips.forEach(eq => modelSet.add(eq.split('::')[0]));

    let html = `<option value="ALL">전체 모델</option>`;
    Array.from(modelSet).sort().forEach(mName => {
        const matched = equipmentModels.find(m => m.name === mName || m.abbr === mName);
        const displayName = matched && matched.abbr ? matched.abbr : mName;
        html += `<option value="${escapeHtml(mName)}">${escapeHtml(displayName)}</option>`;
    });
    modelSel.innerHTML = html;
    modelSel.value = 'ALL';

    if (!modelSel.dataset.bound) {
        modelSel.dataset.bound = '1';
        modelSel.addEventListener('change', () => {
            currentTroubleFilter.model = modelSel.value;
            currentTroubleFilter.equip = 'ALL';

            renderTroubleEquips(currentTroubleFilter.site, currentTroubleFilter.model);
            applyTroubleFilter();
        });
    }

    renderTroubleEquips(siteGroup, 'ALL');
}

function renderTroubleEquips(siteGroup, model) {
    const equipSel = document.getElementById('trouble-equip-filter');
    const deviceData = JSON.parse(localStorage.getItem('device_data')) || {};
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    let equips = [];
    Object.keys(deviceData).forEach(s => {
        if (s !== 'models' && s !== 'details') {
            if (siteGroup === 'ALL' || getSiteGroup(s) === siteGroup) {
                deviceData[s].forEach(e => equips.push({ site: s, equip: e }));
            }
        }
    });

    if (model !== 'ALL') {
        equips = equips.filter(item => item.equip.split('::')[0] === model);
    }

    let html = `<option value="ALL">전체 장비</option>`;
    equips.forEach(item => {
        const parts = item.equip.split('::');
        const rawName = parts[0];
        const serial = parts.length > 1 ? parts[1] : '';
        const matched = equipmentModels.find(m => m.name === rawName || m.abbr === rawName);
        const displayName = matched && matched.abbr ? matched.abbr : rawName;

        const detailData = JSON.parse(localStorage.getItem(`details_${item.site}_${item.equip}`)) || {};
        const custEquipName = (detailData.setup && detailData.setup.custEquipName) ? detailData.setup.custEquipName : '';
        const subText = custEquipName ? ` [${custEquipName}]` : (serial ? ` [${serial}]` : '');

        // [수정] 화면에는 장비명만 표시 (사업장명은 표시하지 않고 검색에만 사용)
        const searchText = `${item.site} ${displayName}${subText}`;
        html += `<option value="${escapeHtml(item.equip)}" data-search="${escapeHtml(searchText)}">${escapeHtml(displayName)}${escapeHtml(subText)}</option>`;
    });
    equipSel.innerHTML = html;
    equipSel.value = 'ALL';

    if (!equipSel.dataset.bound) {
        equipSel.dataset.bound = '1';
        equipSel.addEventListener('change', () => {
            currentTroubleFilter.equip = equipSel.value;
            applyTroubleFilter();
        });
    }
}

function getNormalizedModelName(modelName) {
    if (!modelName) return '';
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    const matched = equipmentModels.find(m => m.name.toLowerCase() === modelName.toLowerCase() || m.abbr.toLowerCase() === modelName.toLowerCase());
    return (matched && matched.abbr) ? matched.abbr.toLowerCase() : modelName.toLowerCase();
}

function applyTroubleFilter() {
    const searchInput = document.getElementById('trouble-search-input');
    currentTroubleFilter.keyword = searchInput ? searchInput.value.trim().toLowerCase() : '';

    localStorage.setItem('lastTroubleFilter', JSON.stringify(currentTroubleFilter));
    localStorage.setItem('lastTroubleCompletedOnly', JSON.stringify(showCompletedOnly));
    if (searchInput) {
        localStorage.setItem('lastTroubleKeyword', searchInput.value);
    }

    const isEtcTab = currentTroubleTab === 'etc'; // [추가] 기타 이슈 메뉴
    let filtered = isEtcTab ? allEtcIssues : allTroubles;

    // 날짜 필터링 대조 적용
    const dateType = currentTroubleFilter.dateType || '1month';
    if (dateType === '1month') {
        const now = new Date();
        const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
        const y = oneMonthAgo.getFullYear();
        const m = String(oneMonthAgo.getMonth() + 1).padStart(2, '0');
        const d = String(oneMonthAgo.getDate()).padStart(2, '0');
        const limitStr = `${y}-${m}-${d}`;

        filtered = filtered.filter(t => {
            const rawDate = t.action_date || t.occur_date || t.date || t.scheduledDate || '';
            const tDate = rawDate.slice(0, 10);
            if (!tDate) return true; // [수정] 날짜 미기록 비정기 작업도 목록에서 누락되지 않도록 포함
            return tDate >= limitStr;
        });
    } else if (dateType === 'year') {
        const targetYear = currentTroubleFilter.year || String(new Date().getFullYear());
        filtered = filtered.filter(t => {
            const rawDate = t.action_date || t.occur_date || t.date || t.scheduledDate || '';
            const tDate = rawDate.slice(0, 10);
            if (!tDate) return true;
            return tDate.startsWith(targetYear);
        });
    } else if (dateType === 'month') {
        const targetYear = currentTroubleFilter.year || String(new Date().getFullYear());
        const targetMonth = currentTroubleFilter.month || String(new Date().getMonth() + 1).padStart(2, '0');
        const prefix = `${targetYear}-${targetMonth}`;
        filtered = filtered.filter(t => {
            const rawDate = t.action_date || t.occur_date || t.date || t.scheduledDate || '';
            const tDate = rawDate.slice(0, 10);
            if (!tDate) return true;
            return tDate.startsWith(prefix);
        });
    } else if (dateType === 'custom') {
        const start = currentTroubleFilter.startDate || '';
        const end = currentTroubleFilter.endDate || '';
        filtered = filtered.filter(t => {
            const rawDate = t.action_date || t.occur_date || t.date || t.scheduledDate || '';
            const tDate = rawDate.slice(0, 10);
            if (!tDate) return true;

            let isStartOk = true;
            if (start) isStartOk = tDate >= start;

            let isEndOk = true;
            if (end) isEndOk = tDate <= end;

            return isStartOk && isEndOk;
        });
    }

    // [추가] 기타 이슈: 사업장·모델·설비명·이슈 내용 등 시트 항목으로 검색
    if (isEtcTab) {
        const kw = currentTroubleFilter.keyword;
        if (kw) {
            filtered = filtered.filter(t => {
                const sh = parseSheetData(t.sheet_data);
                const text = [sh.customer, sh.site, sh.line, sh.model, sh.equip_name, sh.equip_serial, sh.detector_serial,
                    sh.inspector, sh.dept, sh.dept_manager, sh.inspection, sh.result,
                    t.situation, t.symptom, t.cause, t.measure, t.trouble_details,
                    t.updated_by, t.registered_by].join(' ').toLowerCase(); // [추가] 최종 수정자·등록자 이름으로도 검색
                return text.includes(kw);
            });
        }
        // [추가] 사업장·모델·장비 필터
        const rf = getReportFilter();
        if (rf.site || rf.model || rf.equip) {
            filtered = filtered.filter(t => {
                const sh = parseSheetData(t.sheet_data);
                return reportFilterMatch('site', sh, rf.site)
                    && reportFilterMatch('model', sh, rf.model)
                    && reportFilterMatch('equip', sh, rf.equip);
            });
        }
        // [추가] 건수 요약 (날짜·검색 조건 기준), 카드를 누르면 상태로 한 번 더 거름
        renderTroubleSummary(filtered);
        if (troubleStatusFilter) filtered = filtered.filter(t => troubleSummaryMatch(t, troubleStatusFilter));
        renderEtcIssueList(filtered);
        return;
    }

    if (currentTroubleFilter.site !== 'ALL') {
        filtered = filtered.filter(t => getSiteGroup(t.site) === currentTroubleFilter.site);
    }

    if (currentTroubleFilter.model !== 'ALL') {
        filtered = filtered.filter(t => {
            const normalizedFModel = getNormalizedModelName(currentTroubleFilter.model);
            const searchTarget = `${t.equip_id || ''} ${t.equip || ''}`.toLowerCase();

            let isModelMatch = searchTarget.includes(normalizedFModel);
            if (!isModelMatch) {
                const matchModel = (t.equip_id || '').split('::')[1] || (t.equip || '').split(' ')[0] || '';
                isModelMatch = getNormalizedModelName(matchModel) === normalizedFModel;
            }
            return isModelMatch;
        });
    }

    if (currentTroubleFilter.equip !== 'ALL') {
        filtered = filtered.filter(t => {
            const fParts = currentTroubleFilter.equip.split('::');
            const fModel = fParts[0];
            const fSerial = fParts.length > 1 ? fParts[1] : '';

            const normalizedFModel = getNormalizedModelName(fModel);
            const searchTarget = `${t.equip_id || ''} ${t.equip || ''}`.toLowerCase();

            // 모델명 매칭 검사
            let isModelMatch = searchTarget.includes(normalizedFModel);
            if (!isModelMatch) {
                const matchModel = (t.equip_id || '').split('::')[1] || (t.equip || '').split(' ')[0] || '';
                isModelMatch = getNormalizedModelName(matchModel) === normalizedFModel;
            }

            // 시리얼 번호 매칭 검사
            let isSerialMatch = true;
            if (fSerial) {
                isSerialMatch = searchTarget.includes(fSerial.trim().toLowerCase());
            }

            return isModelMatch && isSerialMatch;
        });
    }

    if (currentTroubleFilter.keyword) {
        filtered = filtered.filter(t =>
            (t.equip && t.equip.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.equip_id && t.equip_id.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.situation && t.situation.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.symptom && t.symptom.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.cause && t.cause.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.measure && t.measure.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.prevent && t.prevent.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.trouble_details && t.trouble_details.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.content && t.content.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.worker && t.worker.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.type && t.type.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.detail_type && t.detail_type.toLowerCase().includes(currentTroubleFilter.keyword)) ||
            (t.check_item && t.check_item.toLowerCase().includes(currentTroubleFilter.keyword))
        );
    }

    // [수정] 작성완료 필터 적용: 발생 일시가 기록된 항목(기록여부 녹색)만 표시
    if (showCompletedOnly) {
        filtered = filtered.filter(t => t.occur_date && String(t.occur_date).trim() !== '' && t.occur_date !== '-');
    }

    renderTroubleList(filtered);
}

function setupTroubleEvents() {
    // 모달 닫기 버튼 클릭
    const btnCloseModal = document.getElementById('btn-close-trouble-modal');

    if (btnCloseModal) {
        btnCloseModal.addEventListener('click', closeTroubleModal);
    }

    // 사진 첨부 로직 (용량 및 확장자 검사)
    const imageInput = document.getElementById('trouble-modal-image');
    // [수정] 사진 첨부: 첨부 자료 페이지에 이미지 추가 (PNG/JPG, 1장 1MB, 최대 10장)
    if (imageInput) {
        imageInput.addEventListener('change', function () {
            const files = Array.from(this.files || []);
            if (files.length) addSheetImageFiles(files, getAttachImageList(), getSheetCaretFor('attach')); // [수정] 커서 위치에
            this.value = '';
        });
    }

    setupTroubleSheetEvents();
    setupTroubleShareEvent(); // [추가] 이슈 내부 공유 버튼
    setupEquipWorkLoader(); // [추가] 기타 이슈: 장비 작업 불러오기
    setupTroubleDeleteEvent(); // [추가] 최종 관리자: Trouble 시트 삭제
    setupTroubleRegisterEvent(); // [추가] 등록 버튼
    setupTroubleCompleteEvent(); // [추가] 완료 버튼
    const btnEditDone = document.getElementById('btn-edit-done-trouble');
    if (btnEditDone && !btnEditDone.dataset.bound) {
        btnEditDone.dataset.bound = '1';
        btnEditDone.addEventListener('click', () => finishTroubleEditSession(false)); // [추가] 수정완료: 저장 후 수정 종료
    }
    setupTroubleExportEvents(); // [추가] PDF 출력 / 이미지 복사

    // 모달 내부 저장 버튼 클릭
    const btnSave = document.getElementById('btn-save-trouble');
    if (btnSave) {
        btnSave.addEventListener('click', () => {
            // [추가] 등록된 Trouble: 관리자 이상만, [수정] → 30분 동안 수정 가능 / [수정완료] → 저장 후 수정 종료
            if (isCurrentTroubleRegistered()) {
                if (!troubleEditSession) {
                    const editDenied = troubleManageDeniedReason(getCurrentTroubleItem(), '[수정]'); // [수정] 해당 사업장 관리자만
                    if (editDenied) {
                        alert(editDenied);
                        return;
                    }
                    startTroubleEditSession(); // [수정] → 30분 수정 시작 (그 동안은 일반 계정도 수정 가능)
                    return;
                }
                // [수정] 수정 중 [저장]: 저장만 하고 수정은 계속 (끝내려면 [수정완료])
                if (!checkTroubleImagesReady() || !checkTroubleRequired()) return;
                const editorName = sessionStorage.getItem('userName') || sessionStorage.getItem('userId') || '로그인 사용자';
                if (!confirm(`저장하면 저장한 사람(${editorName})과 시각이 최종 수정 이력으로 남습니다.\n(수정은 계속할 수 있고, 끝내려면 [수정완료]를 누르세요.)\n저장하시겠습니까?`)) return;
                saveTroubleDetail({ keepOpen: true }).then(ok => {
                    if (!ok) return;
                    if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares();
                    alert('저장되었습니다.');
                });
                return;
            }
            if (!checkTroubleImagesReady()) return;
            if (document.getElementById('trouble-detail-modal').dataset.source === 'etc' && !checkTroubleRequired()) return; // [추가] 필수 항목
            // [추가] 저장한 사람이 이력으로 남는다는 확인 팝업
            const saverName = sessionStorage.getItem('userName') || sessionStorage.getItem('userId') || '로그인 사용자';
            const verb = '저장';
            if (!confirm(`${verb}하면 ${verb}한 사람(${saverName})과 시각이 최종 수정 이력으로 남습니다.\n${verb}하시겠습니까?`)) return;
            // [수정] 저장 후 창을 닫지 않고 최종 수정 일자·버튼만 갱신
            saveTroubleDetail({ keepOpen: true }).then(ok => {
                if (!ok) return;
                if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares(); // Home 공유 카드 갱신
                alert(`${verb}되었습니다.`);
            });
        });
    }

    // 테이블 검색(상단 입력창) 필터 연동
    const btnSearch = document.getElementById('btn-trouble-search');
    const inputSearch = document.getElementById('trouble-search-input');
    if (btnSearch) btnSearch.addEventListener('click', applyTroubleFilter);
    if (inputSearch) inputSearch.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') applyTroubleFilter();
    });

    // [추가] 발생 일시를 입력하면 완료 여부를 자동으로 '조치중'으로 변경
    const occurInput = document.getElementById('trouble-modal-occur-date');
    if (occurInput) {
        let prevOccur = '';
        occurInput.addEventListener('focus', () => { prevOccur = occurInput.value; });
        occurInput.addEventListener('change', () => {
            const statusSel = document.getElementById('trouble-modal-status');
            if (statusSel && occurInput.value && !prevOccur) statusSel.value = '조치중';
            prevOccur = occurInput.value;
        });
    }

    // [추가] 작성완료 필터 버튼 이벤트
    const btnToggleCompleted = document.getElementById('btn-toggle-completed-trouble');
    if (btnToggleCompleted) {
        btnToggleCompleted.addEventListener('click', () => {
            btnToggleCompleted.classList.toggle('active');
            showCompletedOnly = btnToggleCompleted.classList.contains('active');
            applyTroubleFilter();
        });
    };

    setupTroubleDateFilterEvents();
    window.addEventListener('resize', adjustAllTextareaHeights);
}

function setupTroubleDateFilterEvents() {
    const typeSelect = document.getElementById('trouble-date-filter-type');
    if (!typeSelect) return;

    typeSelect.addEventListener('change', () => {
        currentTroubleFilter.dateType = typeSelect.value;
        renderDateFilterInputs();
        applyTroubleFilter();
    });

    // 초기 인풋 렌더링
    renderDateFilterInputs();
}

function renderDateFilterInputs() {
    const container = document.getElementById('trouble-date-filter-inputs');
    if (!container) return;

    container.innerHTML = '';
    const type = currentTroubleFilter.dateType || '1month';

    const now = new Date();
    const currentYear = now.getFullYear();

    if (type === 'year') {
        let options = '';
        for (let y = currentYear; y >= currentYear - 5; y--) {
            const selected = (currentTroubleFilter.year === String(y) || (!currentTroubleFilter.year && y === currentYear)) ? 'selected' : '';
            options += `<option value="${y}" ${selected}>${y}년</option>`;
        }
        container.innerHTML = `<select id="trouble-date-year-select" style="width: 80px; height: 32px; background-color: var(--c-bg); color: var(--c-heading); border: 1px solid var(--c-border); border-radius: 4px; padding: 0 8px; box-sizing: border-box; outline: none; cursor: pointer; font-size: 13px;">${options}</select>`;
        
        const yearSelect = document.getElementById('trouble-date-year-select');
        if (yearSelect) {
            currentTroubleFilter.year = yearSelect.value;
            yearSelect.addEventListener('change', () => {
                currentTroubleFilter.year = yearSelect.value;
                applyTroubleFilter();
            });
        }

    } else if (type === 'month') {
        let yearOptions = '';
        for (let y = currentYear; y >= currentYear - 5; y--) {
            const selected = (currentTroubleFilter.year === String(y) || (!currentTroubleFilter.year && y === currentYear)) ? 'selected' : '';
            yearOptions += `<option value="${y}" ${selected}>${y}년</option>`;
        }
        
        let monthOptions = '';
        const curMonth = now.getMonth() + 1;
        for (let m = 1; m <= 12; m++) {
            const mStr = String(m).padStart(2, '0');
            const selected = (currentTroubleFilter.month === mStr || (!currentTroubleFilter.month && m === curMonth)) ? 'selected' : '';
            monthOptions += `<option value="${mStr}" ${selected}>${m}월</option>`;
        }

        container.innerHTML = `
            <select id="trouble-date-year-select" style="width: 80px; height: 32px; background-color: var(--c-bg); color: var(--c-heading); border: 1px solid var(--c-border); border-radius: 4px; padding: 0 8px; box-sizing: border-box; outline: none; cursor: pointer; font-size: 13px;">${yearOptions}</select>
            <select id="trouble-date-month-select" style="width: 65px; height: 32px; background-color: var(--c-bg); color: var(--c-heading); border: 1px solid var(--c-border); border-radius: 4px; padding: 0 8px; box-sizing: border-box; outline: none; cursor: pointer; font-size: 13px;">${monthOptions}</select>
        `;

        const yearSelect = document.getElementById('trouble-date-year-select');
        const monthSelect = document.getElementById('trouble-date-month-select');

        if (yearSelect && monthSelect) {
            currentTroubleFilter.year = yearSelect.value;
            currentTroubleFilter.month = monthSelect.value;

            yearSelect.addEventListener('change', () => {
                currentTroubleFilter.year = yearSelect.value;
                applyTroubleFilter();
            });
            monthSelect.addEventListener('change', () => {
                currentTroubleFilter.month = monthSelect.value;
                applyTroubleFilter();
            });
        }

    } else if (type === 'custom') {
        const startVal = currentTroubleFilter.startDate || '';
        const endVal = currentTroubleFilter.endDate || '';

        container.innerHTML = `
            <input type="date" id="trouble-date-start" style="width: 120px; height: 32px; background-color: var(--c-bg); color: var(--c-heading); border: 1px solid var(--c-border); border-radius: 4px; padding: 0 8px; box-sizing: border-box; outline: none; font-size: 13px;" value="${startVal}">
            <span style="color:var(--c-text-muted);">~</span>
            <input type="date" id="trouble-date-end" style="width: 120px; height: 32px; background-color: var(--c-bg); color: var(--c-heading); border: 1px solid var(--c-border); border-radius: 4px; padding: 0 8px; box-sizing: border-box; outline: none; font-size: 13px;" value="${endVal}">
        `;

        const startInput = document.getElementById('trouble-date-start');
        const endInput = document.getElementById('trouble-date-end');

        if (startInput && endInput) {
            startInput.addEventListener('change', () => {
                currentTroubleFilter.startDate = startInput.value;
                applyTroubleFilter();
            });
            endInput.addEventListener('change', () => {
                currentTroubleFilter.endDate = endInput.value;
                applyTroubleFilter();
            });
        }
    }
}

function openTroubleModal(mode, id = null, source = null) {
    const modal = document.getElementById('trouble-detail-modal');
    const title = document.getElementById('trouble-modal-title');
    if (title) {
        title.textContent = source === 'etc'
            ? (mode === 'add' ? 'Trouble 등록' : 'Trouble 상세 정보')
            : (mode === 'add' ? 'Trouble 등록' : 'Trouble 상세 정보');
    }

    stopTroubleEditSession(); // [수정] 화면 타이머만 멈춤 (수정 가능 시간은 서버에 남아 다시 열면 이어짐)
    modal.dataset.mode = mode;
    modal.dataset.troubleId = id || '';
    modal.dataset.source = source || '';
    // [추가] 위드온 등록 장비는 사업장·모델명·설비명·설비 Serial을 장비 정보 그대로 (수정 불가)
    //  - 기타 이슈는 장비 정보가 없으므로 직접 입력 가능
    ['customer', 'model', 'equip_name', 'equip_serial'].forEach(key => {
        const el = document.querySelector(`#trouble-sheet [data-sheet="${key}"]`);
        if (el) el.readOnly = (source !== 'etc');
    });
    placeTroubleUpdatedInfo(); // [추가] 최종 수정 일자·작성자를 제목 줄에
    placeTroubleStateBadge(); // [추가] 모바일: 상태(작성중/조치중/조치완료)를 제목 오른쪽에
    clearTroubleRequiredMarks(); // [추가] 필수 항목 빨간 표시 초기화
    modal.dataset.equipId = '';

    // 사진 첨부 초기화
    currentTroubleImageBase64 = '';
    const imageInput = document.getElementById('trouble-modal-image');
    const removeBtn = document.getElementById('btn-remove-trouble-image');
    const previewContainer = document.getElementById('trouble-image-preview-container');
    const previewImg = document.getElementById('trouble-image-preview');
    if (imageInput) imageInput.value = '';
    if (previewImg) previewImg.src = '';
    if (previewContainer) previewContainer.style.display = 'none';
    if (removeBtn) removeBtn.style.display = 'none';

    const siteSelect = document.getElementById('trouble-modal-site');
    const equipInput = document.getElementById('trouble-modal-equip');
    const occurDateInput = document.getElementById('trouble-modal-occur-date');
    const actionDateInput = document.getElementById('trouble-modal-action-date');
    const statusInput = document.getElementById('trouble-modal-status');
    const workerInput = document.getElementById('trouble-modal-worker');
    const memoInput = document.getElementById('trouble-modal-content'); // [수정] 세부내용

    // [추가] 세부 항목 입력창
    const situationEl = document.getElementById('trouble-modal-situation');
    const symptomEl = document.getElementById('trouble-modal-symptom');
    const causeEl = document.getElementById('trouble-modal-cause');
    const actionEl = document.getElementById('trouble-modal-action-taken');
    const preventionEl = document.getElementById('trouble-modal-preventive');

    // 폼 내용 초기화
    if (siteSelect) siteSelect.value = '';
    if (equipInput) equipInput.value = '';
    if (occurDateInput) occurDateInput.value = '';
    if (actionDateInput) actionDateInput.value = '';
    if (statusInput) statusInput.value = '조치중'; // [수정] 신규 등록 시 기본값을 '조치중'으로 변경
    if (workerInput) workerInput.value = '';
    if (memoInput) memoInput.value = '';
    if (situationEl) situationEl.value = '';
    if (symptomEl) symptomEl.value = '';
    if (causeEl) causeEl.value = '';
    if (actionEl) actionEl.value = '';
    if (preventionEl) preventionEl.value = '';
    fillTroubleSheet(null); // [추가] 시트 항목 초기화

    // [추가] 기타 이슈는 작업 이력과 연결되지 않으므로 조치 일을 직접 입력
    if (actionDateInput) actionDateInput.readOnly = source !== 'etc';

    if (mode === 'edit' && id) {
        const troubleData = findTroubleItem(id, source);
        if (troubleData) {
            modal.dataset.equipId = troubleData.equip_id || '';
            // 장비 리스트에서 가져온 데이터로 입력창 자동 세팅
            if (siteSelect) siteSelect.value = troubleData.site || '';
            if (equipInput) equipInput.value = troubleData.equip || '';

            if (occurDateInput && troubleData.occur_date) {
                // [수정] 이슈 발생일은 일자만 (예전 '일자T시간' 값은 일자만 사용)
                occurDateInput.value = String(troubleData.occur_date).substring(0, 10);
            }
            if (actionDateInput && troubleData.action_date) {
                actionDateInput.value = troubleData.action_date.substring(0, 10);
            }

            // 이전에 기록된 '기록완료'는 조치완료로 표시
            if (statusInput) statusInput.value = (troubleData.status === '조치완료' || troubleData.status === '기록완료') ? '조치완료' : '조치중';
            if (workerInput) workerInput.value = troubleData.worker || '';

            // [수정] source 제약 없이 모든 트러블 이력 소스에 대해 진행 경과(JSON) 바인딩 수행
            bindTroubleContentAndImage(troubleData);
            fillTroubleSheet(troubleData); // [추가] 공유 시트 항목 (저장값 또는 ADMIN 장비 정보 자동 입력)
            loadTroubleImages(troubleData.id, troubleData.source); // [추가] 이 건의 이미지만 불러오기

            // [추가] 최종 수정일 · 수정자
            setTroubleUpdatedInfo(troubleData.updated_at, troubleData.updated_by);
            setTroubleShareButton(source === 'trouble' || source === 'etc', !!troubleData.is_shared, troubleData.shared_by, troubleData.shared_at);



        }
    } else {
        // 등록(Add) 모드일 때 기본 담당자 이름 채우기
        if (workerInput) workerInput.value = sessionStorage.getItem('userName') || sessionStorage.getItem('userId') || '';
        // [추가] 기타 이슈 등록: 점검자 칸에 로그인 사용자 이름 기본 입력
        if (source === 'etc') {
            const inspectorEl = document.querySelector('#trouble-sheet [data-sheet="inspector"]');
            if (inspectorEl && !inspectorEl.value) inspectorEl.value = sessionStorage.getItem('userName') || '';
        }
    }
    if (mode !== 'edit') {
        setTroubleUpdatedInfo('', '');
        setTroubleShareButton(false, false);
        troubleImageRequestSeq++; // 진행 중인 이미지 불러오기 무시
        setTroubleImagesState('1');
    }

    prepareEtcEquipPicker(source); // [추가] 기타 이슈: 사업장·설비명 등록 장비 선택 / 직접입력
    updateTroubleDeleteButton(); // [추가] 최종 관리자: 삭제 버튼
    resumeTroubleEditSession(); // [추가] 수정 중이던 Trouble이면 남은 시간 이어서
    updateTroubleRegisterButtons(); // [추가] 등록 / 저장 / 수정 / 완료 버튼
    setTroubleDirty(false); // [추가] 방금 연 창은 저장할 내용 없음

    if (modal) {
        modal.style.display = 'flex';
        // 모달창 렌더링 속도 지연(모바일 등)에 대처하기 위해 3회에 걸쳐 시간차 순차 호출
        setTimeout(adjustAllTextareaHeights, 50);
        setTimeout(adjustAllTextareaHeights, 150);
        setTimeout(adjustAllTextareaHeights, 300);
    }
}

function bindTroubleContentAndImage(data, excludeMemo = false) {
    const situationEl = document.getElementById('trouble-modal-situation');
    const symptomEl = document.getElementById('trouble-modal-symptom');
    const causeEl = document.getElementById('trouble-modal-cause');
    const actionEl = document.getElementById('trouble-modal-action-taken');
    const preventionEl = document.getElementById('trouble-modal-preventive');
    const memoInput = document.getElementById('trouble-modal-content');
    const previewContainer = document.getElementById('trouble-image-preview-container');
    const previewImg = document.getElementById('trouble-image-preview');
    const removeBtn = document.getElementById('btn-remove-trouble-image');

    let parsed = null;
    if (data.content) {
        parsed = data.content;
        if (typeof parsed === 'string' && parsed.startsWith('{')) {
            try { parsed = JSON.parse(parsed); } catch (e) { }
        }
    }

    // [엄격] 트러블 상황에는 오직 trouble_log.situation 컬럼 데이터만 들어감 (maint_log.memo 유입 원천 차단)
    if (situationEl) situationEl.value = data.situation || '';
    if (symptomEl) symptomEl.value = data.symptom || '';
    if (causeEl) causeEl.value = data.cause || '';
    if (actionEl) actionEl.value = data.measure || '';
    // [추가] Trouble 증상·원인·조치사항이 모두 비어 있으면 작업 이력(작업 상세 정보)에 기록한 증상/원인/조치사항으로 자동 입력
    if (!data.symptom && !data.cause && !data.measure && (data.log_symptom || data.log_cause || data.log_action)) {
        if (symptomEl) symptomEl.value = data.log_symptom || '';
        if (causeEl) causeEl.value = data.log_cause || '';
        if (actionEl) actionEl.value = data.log_action || '';
    }
    if (preventionEl) preventionEl.value = data.prevent || '';

    // [전용] trouble_details 멀티라인 포맷 텍스트를 세부사항(memoInput) 입력창에 가독성 높게 바인딩
    if (!excludeMemo && memoInput) {
        let memoVal = data.trouble_details || data.memo || '';
        if (typeof memoVal === 'string' && memoVal.trim().startsWith('{')) {
            try {
                const parsedMemo = JSON.parse(memoVal);
                memoVal = parsedMemo.trouble_memo || parsedMemo.situation || memoVal;
            } catch (e) { }
        }
        memoInput.value = memoVal || '';
    }

    if (data.image_data) {
        currentTroubleImageBase64 = data.image_data;
        // [추가] 작업내용 불러오기로 가져온 사진은 첨부 자료에 추가
        if (excludeMemo) {
            const list = getAttachImageList();
            if (list && /^data:image\/(png|jpeg|jpg);base64,/.test(data.image_data)) addSheetImage(list, data.image_data);
        }
        if (previewImg) previewImg.src = currentTroubleImageBase64;
        if (previewContainer) previewContainer.style.display = 'block';
        if (removeBtn) removeBtn.style.display = 'inline-block';
    }

    // 불러오기 된 텍스트 데이터의 길이에 맞추어 텍스트 창 높이 자동 갱신 (지연 호출 3회)
    setTimeout(adjustAllTextareaHeights, 50);
    setTimeout(adjustAllTextareaHeights, 150);
    setTimeout(adjustAllTextareaHeights, 300);
}

function closeTroubleModal() {
    const modal = document.getElementById('trouble-detail-modal');
    if (modal) modal.style.display = 'none';
    closeTroubleFinalModal(); // [추가] 최종 결과 입력 창도 닫기
    setTroubleDirty(false);
    stopTroubleEditSession(); // [수정] 창을 닫아도 수정 가능 시간 유지 (서버 기준, 다시 열면 이어서 수정)
}

/* --------------------------------------------------------------------------
   [추가] 저장하지 않은 수정 내용 표시 → 뒤로가기로 닫을 때 저장 여부 확인 (common.js)
   - 창을 열 때·저장에 성공하면 초기화, 직접 입력·선택·이미지 추가/삭제·작업 불러오기 시 표시
   -------------------------------------------------------------------------- */
function setTroubleDirty(on) {
    const modal = document.getElementById('trouble-detail-modal');
    if (modal) modal.dataset.dirty = on ? '1' : '';
}

function markTroubleDirtyFromEvent(e) {
    const t = e.target;
    if (!t || !t.closest || !t.closest('#trouble-detail-modal')) return;
    if (t.closest('.ss-search, .tw-overlay, .ts-toolbar')) return; // 검색어·작업 불러오기 창·관리 줄은 제외
    setTroubleDirty(true);
}
document.addEventListener('input', markTroubleDirtyFromEvent);
document.addEventListener('change', markTroubleDirtyFromEvent);

window.modalCloseGuards = window.modalCloseGuards || {};
window.modalCloseGuards['trouble-detail-modal'] = {
    name: 'Trouble 상세 정보',
    isDirty: () => {
        const modal = document.getElementById('trouble-detail-modal');
        return !!(modal && modal.dataset.dirty === '1' && !isTroubleSheetLocked());
    },
    save: () => {
        if (!checkTroubleImagesReady()) return Promise.resolve(false);
        return saveTroubleDetail({ keepOpen: true }).then(ok => {
            if (ok && typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares();
            return ok;
        });
    },
    close: closeTroubleModal
};

// [추가] 위드온 등록 장비 목록 열 정의 (PC는 기존 순서, 모바일은 상태 → 공유 → 작업일 → Trouble 내용 → ...)
const WITHON_COLUMN_TITLES = {
    status: '조치여부', date: '작업일(조치일)', site: '사업장', equip: '장비명', type: '작업 구분',
    dt1: '세부 구분1', dt2: '세부 구분2', dt3: '세부 구분3', check: '점검 항목',
    content: 'Trouble 내용 (상황)', worker: '조치자', share: '공유'
};
const WITHON_ORDER_PC = ['status', 'date', 'site', 'equip', 'type', 'dt1', 'dt2', 'dt3', 'check', 'content', 'worker', 'share'];
const WITHON_ORDER_MOBILE = ['status', 'share', 'date', 'content', 'site', 'equip', 'type', 'dt1', 'dt2', 'dt3', 'check', 'worker'];
let lastTroubleRenderList = [];

function renderTroubleListHeader(order) {
    const headRow = document.querySelector('#trouble-table thead tr');
    if (!headRow) return;
    const mobile = order === WITHON_ORDER_MOBILE;
    headRow.innerHTML = order.map((k, i) => {
        const title = (k === 'status' && mobile) ? '상태' : WITHON_COLUMN_TITLES[k];
        return i === 0 ? `<th style="width: 70px;">${title}</th>` : `<th>${title}</th>`;
    }).join('');
}

function renderTroubleList(dataList = []) {
    const tbody = document.getElementById('trouble-tbody');
    lastTroubleRenderList = dataList || [];
    const order = etcMobileQuery.matches ? WITHON_ORDER_MOBILE : WITHON_ORDER_PC;
    renderTroubleListHeader(order);
    if (tbody) {
        if (dataList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="12" class="list-empty-msg" style="padding:30px;">조건에 맞는 Trouble 이력이 없습니다.</td></tr>';
            return;
        }
        tbody.innerHTML = dataList.map(t => {
            let dt1 = t.detail_type || '-';
            let dt2 = t.detail_type2 || '-';
            let dt3 = t.detail_type3 || '-';

            if (dt1 && dt1.includes(' > ')) {
                const parts = dt1.split(' > ');
                dt1 = parts[0] ? parts[0].trim() : '-';
                if (parts[1]) dt2 = parts[1].trim();
                if (parts[2]) dt3 = parts[2].trim();
            } else if (dt2 && dt2.includes(' > ')) {
                const parts = dt2.split(' > ');
                if (dt1 === '-' || !dt1) dt1 = parts[0] ? parts[0].trim() : '-';
                dt2 = parts[1] ? parts[1].trim() : dt2;
                if (parts[2]) dt3 = parts[2].trim();
            }

            let rawCheckItem = t.check_item || '-';
            let displayCheckItem = rawCheckItem;

            if (rawCheckItem !== '-') {
                let items = rawCheckItem.split(',').map(s => s.trim()).filter(Boolean);
                let cleanedItems = [];

                items.forEach(item => {
                    let pure = item.replace(/\[(?:유상|무상[^\]]*|기타)\]/g, '').trim();
                    const kwMatch = pure.match(/^(.*?(?:파트 이상\s*\(?(?:교체|수리)\)?|물품 이상\s*\(?(?:교체|수리)\)?|용액\s*\/?\s*용자 이상))\s*-\s*(.*)$/);
                    if (kwMatch) {
                        if (dt3 === '-' || !dt3) {
                            dt3 = kwMatch[1].trim();
                        }
                        pure = kwMatch[2].trim();
                    } else {
                        const defaultKeywords = ["현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상", "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"];
                        if (defaultKeywords.includes(pure)) {
                            if (dt3 === '-' || !dt3) {
                                dt3 = pure;
                            }
                            pure = '';
                        }
                    }
                    if (pure) cleanedItems.push(pure);
                });

                if (cleanedItems.length > 1) {
                    displayCheckItem = `${cleanedItems[0]} 외 ${cleanedItems.length - 1}개`;
                } else if (cleanedItems.length === 1) {
                    displayCheckItem = cleanedItems[0];
                } else {
                    displayCheckItem = '-';
                }
            }

            let equipMain = escapeHtml(t.equip || '-');
            let equipSubHtml = '';
            if (t.equip && t.equip !== '-') {
                const matchCust = t.equip.match(/^(.*?) \[(.*?)\]$/);
                const matchSerial = t.equip.match(/^(.*?) \((.*?)\)$/);
                let modelPart = t.equip;
                let subVal = '';
                let isCust = false;

                if (matchCust) {
                    modelPart = matchCust[1];
                    subVal = matchCust[2];
                    isCust = true;
                } else if (matchSerial) {
                    modelPart = matchSerial[1];
                    subVal = matchSerial[2];
                }

                // 모델명 약어 치환용 로컬스토리지 매핑 검색
                const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
                const matchedModel = equipmentModels.find(m => m.name.toLowerCase() === modelPart.toLowerCase() || m.abbr.toLowerCase() === modelPart.toLowerCase());
                const modelAbbr = matchedModel ? matchedModel.abbr : modelPart;

                equipMain = escapeHtml(modelAbbr);
                if (subVal) {
                    if (isCust) {
                        equipSubHtml = `<div style="color: var(--c-blue); font-size: 11px; margin-top: 2px;">[${escapeHtml(subVal)}]</div>`;
                    } else {
                        equipSubHtml = `<div style="color: var(--c-text-muted); font-size: 11px; margin-top: 2px;">(${escapeHtml(subVal)})</div>`;
                    }
                }
            }

            // [수정] trouble 내용 (상황) 컬럼에 트러블 상황(situation) 우선 표시
            let sitText = (t.situation || '').trim();
            let tooltipContent = '';

            if (typeof t.content === 'string' && t.content.startsWith('{')) {
                try {
                    const parsed = JSON.parse(t.content);
                    if (!sitText && parsed.situation) sitText = parsed.situation.trim();
                    const arr = [];
                    if (sitText) arr.push(`[상황] ${sitText}`);
                    if (parsed.symptom) arr.push(`[증상] ${parsed.symptom}`);
                    if (parsed.cause) arr.push(`[원인] ${parsed.cause}`);
                    if (parsed.action) arr.push(`[조치] ${parsed.action}`);
                    if (parsed.prevention) arr.push(`[대책] ${parsed.prevention}`);
                    if (parsed.trouble_memo) arr.push(`[메모] ${parsed.trouble_memo}`);
                    tooltipContent = arr.join('\n');
                } catch (e) { }
            }

            if (!tooltipContent) {
                const arr = [];
                if (sitText) arr.push(`[상황] ${sitText}`);
                if (t.symptom) arr.push(`[증상] ${t.symptom}`);
                if (t.cause) arr.push(`[원인] ${t.cause}`);
                if (t.measure) arr.push(`[조치] ${t.measure}`);
                if (t.prevent) arr.push(`[대책] ${t.prevent}`);
                if (t.trouble_details) arr.push(`[메모] ${t.trouble_details}`);
                tooltipContent = arr.join('\n');
            }

            let displayContent = sitText || (t.trouble_details && t.trouble_details !== '-' ? t.trouble_details : '') || (t.memo && t.memo !== '-' ? t.memo : '-');
            if (!displayContent || displayContent === '-') displayContent = '-';

            // [수정] 조치여부(모바일: 상태): 상세 정보의 완료 여부 그대로 표시
            //  - 조치완료(녹색불, 이전 '기록완료' 포함) / 조치중(주황불) / 미기록(빈 원)
            let recordIcon = '<span style="color: var(--c-text-muted); font-size: 16px;" title="미기록">○</span>';
            if (t.status === '조치완료' || t.status === '기록완료') {
                recordIcon = '<span style="color: var(--c-green); font-size: 16px;" title="조치완료">●</span>';
            } else if (t.status === '조치중') {
                recordIcon = '<span style="color: var(--c-orange, #f0883e); font-size: 16px;" title="조치중">●</span>';
            }

            const cells = {
                status: `<td style="text-align: center;">${recordIcon}</td>`,
                date: `<td style="text-align: center;">${t.action_date || t.occur_date || '-'}</td>`,
                site: `<td style="text-align: center;">${escapeHtml(t.site || '-')}</td>`,
                equip: `<td style="text-align: left; padding-left: 10px;">
                    <div style="font-weight: bold;">${equipMain}</div>
                    ${equipSubHtml}
                </td>`,
                type: `<td style="text-align: center;">${escapeHtml(t.type || '-')}</td>`,
                dt1: `<td style="text-align: center;">${escapeHtml(dt1)}</td>`,
                dt2: `<td style="text-align: center;">${escapeHtml(dt2)}</td>`,
                dt3: `<td style="text-align: center;">${escapeHtml(dt3)}</td>`,
                check: `<td style="text-align: left; padding-left: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(t.check_item || '')}">${escapeHtml(displayCheckItem)}</td>`,
                content: `<td style="text-align: left; padding-left: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(tooltipContent)}">${escapeHtml(displayContent)}</td>`,
                worker: `<td style="text-align: center;">${escapeHtml(t.worker || '-')}</td>`,
                share: `<td style="text-align: center;">${t.is_shared ? '<span style="color: var(--c-orange, #f0883e); font-weight: bold;" title="Home 이슈 공유 중">공유</span>' : '-'}</td>`
            };
            return `<tr data-id="${t.id}" data-source="${t.source || 'trouble'}" style="cursor: pointer;">${order.map(k => cells[k]).join('')}</tr>`;
        }).join('');

        // 리스트 행 클릭 시 상세 모달 열기 이벤트 바인딩
        tbody.querySelectorAll('tr').forEach(tr => {
            tr.addEventListener('click', () => {
                const troubleId = tr.dataset.id;
                const source = tr.dataset.source;
                openTroubleModal('edit', troubleId, source);
            });
        });
    }
}

/**
 * 모바일 환경에서 textarea의 높이를 입력된 텍스트 길이에 맞춰 자동으로 조절합니다.
 * @param {HTMLTextAreaElement} el 
 */
function adjustTextareaHeight(el) {
    if (!el) return;

    // 개별 입력창의 스크롤바 및 크기 조절 손잡이를 완전히 제거
    el.style.overflowY = 'hidden';
    el.style.resize = 'none';
    el.style.height = 'auto';

    // [수정] 시트 칸: 기본 줄 수(rows)만큼의 높이를 최소로 두고 내용에 맞춰 늘어남
    const rows = parseInt(el.getAttribute('rows') || '1', 10);
    let minHeight = Math.max(26, rows * 20 + 8);

    // 텍스트 내용의 높이(scrollHeight)와 최소 높이 중 더 큰 값으로 설정
    const targetHeight = Math.max(el.scrollHeight, minHeight);
    el.style.height = targetHeight + 'px';
}

/**
 * 모달 내부의 모든 진행 경과 및 세부사항 입력 창의 높이를 조절합니다.
 */
function adjustAllTextareaHeights() {
    document.querySelectorAll('#trouble-sheet textarea').forEach(el => adjustTextareaHeight(el));
}

/* ==========================================================================
   [추가] 운영설비 이슈 내부 공유 시트 (기본정보 자동 입력 · 수기 입력 · 협의 이력)
   ========================================================================== */
const SHEET_FIELD_KEYS = ['customer', 'site', 'line', 'inspector', 'equip_name', 'model', 'delivery',
    'detector_serial', 'equip_serial', 'dept', 'dept_manager', 'share_scope', 'inspection', 'result', 'final_cause', 'final_result'];

function parseSheetData(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) {
        return {};
    }
}

// ADMIN 장비 정보에서 가져올 수 있는 기본값 (저장된 값이 없을 때만 사용)
function getSheetAutoValues(t) {
    const eq = (t && t.equip_info) || {};
    const lineParts = [eq.floor, eq.detail_loc].map(v => String(v || '').trim()).filter(Boolean);
    let model = eq.name || '';
    if (model) {
        const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
        const matched = equipmentModels.find(m => m.name === model || m.abbr === model);
        if (matched && matched.name) model = matched.name;
    }
    return {
        customer: eq.site_name || (t && t.site) || '',
        site: eq.building || '',
        line: lineParts.join(' '),
        inspector: (t && t.worker && t.worker !== '-') ? t.worker : '',
        equip_name: eq.cust_equip_name || '',
        model: model,
        delivery: eq.delivery_date || '',
        detector_serial: '',
        equip_serial: eq.serial || '',
        dept: '',
        dept_manager: '',
        inspection: '',
        result: ''
    };
}

// [추가] 납품일 (캘린더 선택)
//  - 2024-03-05 / 2024.3.5 / 2024/03/05 형식은 날짜로 바꿔 표시
//  - 날짜가 아닌 예전 입력값(예: 2019)은 지워지지 않도록 글자 칸으로 그대로 표시, 지우면 다시 날짜 칸
function normalizeDeliveryDate(v) {
    const m = String(v || '').trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!m) return null;
    const mm = Number(m[2]), dd = Number(m[3]);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return `${m[1]}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function setTroubleDeliveryValue(v) {
    const el = document.getElementById('trouble-modal-delivery');
    if (!el) return;
    const raw = String(v || '').trim();
    const d = normalizeDeliveryDate(raw);
    if (!raw || d) {
        el.type = 'date';
        el.value = d || '';
        el.title = '';
    } else {
        el.type = 'text';
        el.value = raw;
        el.title = '예전에 입력한 값입니다. 지우면 캘린더에서 날짜를 고를 수 있습니다.';
    }
}

document.addEventListener('input', (e) => {
    const el = e.target;
    if (el && el.id === 'trouble-modal-delivery' && el.type === 'text' && !el.value.trim()) {
        el.type = 'date';
        el.title = '';
        el.focus();
    }
});

// [추가] 공유범위 (팀내 / 사업부 / 사장님 공유, 여러 개 선택 가능)
//  - 숨긴 칸(share_scope)에 '팀내 공유,사업부 공유' 형태로 저장
function syncTroubleScopeChecks() {
    const hidden = document.querySelector('#trouble-sheet [data-sheet="share_scope"]');
    const picked = String((hidden && hidden.value) || '').split(',').map(x => x.trim());
    document.querySelectorAll('#ts-share-scope input[type="checkbox"]').forEach(c => { c.checked = picked.includes(c.value); });
}

document.addEventListener('change', (e) => {
    if (!e.target || !e.target.closest || !e.target.closest('#ts-share-scope')) return;
    const hidden = document.querySelector('#trouble-sheet [data-sheet="share_scope"]');
    if (!hidden) return;
    hidden.value = Array.from(document.querySelectorAll('#ts-share-scope input[type="checkbox"]:checked')).map(c => c.value).join(',');
});

function fillTroubleSheet(t) {
    const saved = parseSheetData(t && t.sheet_data);
    const auto = t ? getSheetAutoValues(t) : {};
    document.querySelectorAll('#trouble-sheet [data-sheet]').forEach(el => {
        const key = el.dataset.sheet;
        // 한 번 저장된 항목은 저장값 유지 (지운 값도 그대로), 저장 전이면 장비 정보에서 자동 입력
        const v = Object.prototype.hasOwnProperty.call(saved, key) ? (saved[key] || '') : (auto[key] || '');
        if (key === 'delivery') setTroubleDeliveryValue(v); // [추가] 납품일: 날짜 칸 (예전 글자 값은 그대로 표시)
        else el.value = v;
    });
    syncTroubleScopeChecks(); // [추가] 공유범위 체크 표시
    renderConsultRows(Array.isArray(saved.consults) ? saved.consults : []);
    // [추가] 글 사이 이미지 위치 (이미지는 loadTroubleImages()에서 받은 뒤 이 위치에 배치)
    sheetImagePosStash = (saved.image_pos && typeof saved.image_pos === 'object') ? saved.image_pos : {};
    sheetImageWidthStash = (saved.image_w && typeof saved.image_w === 'object') ? saved.image_w : {}; // [추가] 이미지 크기
    renderSheetImages({}); // 이미지는 loadTroubleImages()에서 1건만 따로 불러옴
    const modal = document.getElementById('trouble-detail-modal');
    if (modal) modal.dataset.attachMigrated = saved.attach_migrated ? '1' : '';
}

/* --------------------------------------------------------------------------
   [추가] 상세 정보 이미지 지연 불러오기
   - 목록에는 이미지를 받지 않고, 상세 정보를 열 때 그 1건의 이미지만 서버에서 받음
   - 이미지를 다 받기 전에는 저장을 막음 (이미지가 빈 채로 저장되어 지워지는 것 방지)
   -------------------------------------------------------------------------- */
let troubleImageRequestSeq = 0;

/* --------------------------------------------------------------------------
   [수정] Trouble 상세 정보 저장 (저장 버튼 · 이슈 공유 시 공통)
   - keepOpen: true 이면 저장 후 창을 닫지 않음 (이슈 공유 전 저장)
   - 결과: Promise<boolean>
   -------------------------------------------------------------------------- */
function checkTroubleImagesReady() {
    const modal = document.getElementById('trouble-detail-modal');
    // 이미지를 다 불러온 뒤에만 저장 (덜 불러온 채 저장하면 이미지가 지워짐)
    if (modal.dataset.imagesLoaded === 'loading') {
        alert('이미지를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
        return false;
    }
    if (modal.dataset.imagesLoaded === 'error') {
        alert('이미지를 불러오지 못해 저장할 수 없습니다.\n창을 닫고 다시 열어 주세요. (저장하면 기존 이미지가 지워질 수 있습니다.)');
        return false;
    }
    return true;
}

function saveTroubleDetail({ keepOpen = false, register = false } = {}) {
    const modal = document.getElementById('trouble-detail-modal');
    const mode = modal.dataset.mode || 'add';
    const troubleId = modal.dataset.troubleId || Date.now();
    const equipId = modal.dataset.equipId || '';
    const source = modal.dataset.source || 'trouble';
    if (source === 'etc' && !checkTroubleRequired()) return Promise.resolve(false); // [추가] 사업장·설비명 필수

    // [추가] 5개 항목(JSON) 및 진행경과(memo) 분리 수집
    const situationEl = document.getElementById('trouble-modal-situation');
    const symptomEl = document.getElementById('trouble-modal-symptom');
    const causeEl = document.getElementById('trouble-modal-cause');
    const actionEl = document.getElementById('trouble-modal-action-taken'); // [수정] 올바른 HTML ID 매핑
    const preventionEl = document.getElementById('trouble-modal-preventive'); // [수정] 올바른 HTML ID 매핑
    const memoEl = document.getElementById('trouble-modal-content'); // [수정] 우측 세부내용(메모) 영역

    const memoVal = memoEl ? memoEl.value : '';
    const siteVal = document.getElementById('trouble-modal-site') ? document.getElementById('trouble-modal-site').value : '';
    const equipVal = document.getElementById('trouble-modal-equip') ? document.getElementById('trouble-modal-equip').value : '';

    const typeEl = document.getElementById('trouble-modal-type');
    const dt1El = document.getElementById('trouble-modal-detail-type');
    const dt2El = document.getElementById('trouble-modal-detail-type2');
    const dt3El = document.getElementById('trouble-modal-detail-type3');

    const occurDateVal = document.getElementById('trouble-modal-occur-date') ? document.getElementById('trouble-modal-occur-date').value : '';
    // [수정] 완료 여부: 발생 일시가 있으면 선택한 값(조치중 / 조치완료), 없으면 미기록
    const statusSel = document.getElementById('trouble-modal-status');
    // [수정] 기타 이슈는 발생일과 상관없이 선택한 완료 여부(조치중 / 조치완료) 그대로
    const statusVal = (source === 'etc' || (occurDateVal && occurDateVal.trim() !== '' && occurDateVal !== '-'))
        ? (statusSel && statusSel.value ? statusSel.value : '조치중') : '미기록';

    // [독립 저장 및 오염 방지] 5개 항목은 오직 trouble_log의 전용 컬럼으로만 저장
    const payload = {
        id: troubleId,
        equip_id: equipId,
        site: siteVal,
        equip: equipVal,
        type: typeEl && typeEl.value ? typeEl.value : '비정기',
        situation: situationEl ? situationEl.value : '',
        symptom: symptomEl ? symptomEl.value : '',
        cause: causeEl ? causeEl.value : '',
        measure: actionEl ? actionEl.value : '',
        occur_date: occurDateVal,
        action_date: document.getElementById('trouble-modal-action-date') ? document.getElementById('trouble-modal-action-date').value : '',
        trouble_details: memoVal, // 세부사항 창(trouble-modal-content)의 텍스트만 전달
        memo: memoVal, // maint_log.memo에도 순수 세부사항만 전달 (situation 전이 완전 차단)
        worker: document.getElementById('trouble-modal-worker') ? document.getElementById('trouble-modal-worker').value : '',
        status: statusVal,
        image_data: currentTroubleImageBase64,
        sheet_data: collectTroubleSheet(), // [추가] 공유 시트 항목
        source: source
    };

    // detail_type 1,2,3는 모달 요소에 유효한 값이 존재할 때만 전송 (기존값 삭제 방지)
    // [수정] 재발방지 대책 칸이 화면에 없으면 보내지 않음 (기존 저장값 유지)
    if (preventionEl) payload.prevent = preventionEl.value;
    if (dt1El && dt1El.value) payload.detail_type = dt1El.value;
    if (dt2El && dt2El.value) payload.detail_type2 = dt2El.value;
    if (dt3El && dt3El.value) payload.detail_type3 = dt3El.value;

    if (register) payload.register = true; // [추가] 등록
    const action = mode === 'add' ? 'CREATE' : 'UPDATE';
    const isEtc = source === 'etc'; // [추가] 기타 이슈: 장비·작업 이력과 연결하지 않는 전용 API
    const url = isEtc ? '/api/trouble/etc' : '/api/trouble/crud';
    if (isEtc && mode === 'add') delete payload.id;

    return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
        body: JSON.stringify({ action: action, payload: payload })
    })
        .then(res => res.json())
        .then(data => {
            if (data.status !== 'success') {
                alert('저장 실패: ' + data.message);
                return false;
            }
            setTroubleDirty(false); // [추가] 저장 완료 → 저장할 내용 없음
            const savedId = isEtc && data.id ? data.id : troubleId;
            const reload = isEtc ? fetchEtcIssues : fetchTroubles;
            if (keepOpen) {
                // 신규 등록이었다면 이후 수정으로 처리
                modal.dataset.mode = 'edit';
                modal.dataset.troubleId = String(savedId);
                return reload().then(() => {
                    const t = findTroubleItem(savedId, source);
                    if (t) setTroubleUpdatedInfo(t.updated_at, t.updated_by);
                    updateTroubleRegisterButtons(); // [추가] 등록 후 [저장] → [수정]
                    updateTroubleDeleteButton();
                    return true;
                });
            }
            alert('저장되었습니다.');
            closeTroubleModal();
            reload();
            if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares(); // Home 공유 카드 갱신
            return true;
        })
        .catch(err => {
            console.error(err);
            alert('통신 중 오류가 발생했습니다.');
            return false;
        });
}

/* --------------------------------------------------------------------------
   [추가] PDF 출력 / 이미지 복사
   - 지금 화면의 시트를 그대로 출력 양식으로 바꿔 사용 (저장하지 않은 내용도 포함)
   - 1 페이지: 공유 시트, 2 페이지: 첨부 자료 (설명·이미지가 없으면 생략)
   -------------------------------------------------------------------------- */
function buildTroubleExportNode() {
    const src = document.getElementById('trouble-sheet');
    const modal = document.getElementById('trouble-detail-modal');
    if (!src) return null;
    const clone = src.cloneNode(true);
    clone.removeAttribute('id');

    // 입력 칸 -> 글자 (cloneNode 는 입력 중인 값을 복사하지 않으므로 원본 값으로 채움)
    const srcFields = src.querySelectorAll('input, textarea');
    const cloneFields = clone.querySelectorAll('input, textarea');
    cloneFields.forEach((el, idx) => {
        const s = srcFields[idx];
        if (!s || s.type === 'file' || s.type === 'hidden' || s.classList.contains('ts-ce-src')) { el.remove(); return; } // 숨긴 원래 칸은 입력창으로 출력
        // (글·이미지 칸은 숨긴 원래 칸 대신 입력창을 아래에서 출력용으로 바꿈)
        // [추가] 체크박스(공유범위) -> ☑ / ☐
        if (s.type === 'checkbox') {
            const mark = document.createElement('span');
            mark.className = 'ts-scope-mark';
            mark.textContent = s.checked ? '☑' : '☐';
            el.replaceWith(mark);
            return;
        }
        let v = (s.tagName === 'TEXTAREA' ? nativeTextValue(s) : s.value) || '';
        if (s.type === 'datetime-local') v = v.replace('T', ' ');
        const d = document.createElement('div');
        d.className = 'ts-static' + (el.classList.contains('ts-center') ? ' ts-center' : '');
        d.textContent = v;
        el.replaceWith(d);
    });
    // [추가] 글·이미지 입력창 -> 출력용 (글과 이미지 순서 그대로)
    clone.querySelectorAll('.ts-ce').forEach(ce => {
        ce.removeAttribute('contenteditable');
        ce.removeAttribute('style');
        ce.className = 'ts-static ts-ce-static';
        ce.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'));
        ce.querySelectorAll('.ts-img-selected, .ts-img-resizing').forEach(x => x.classList.remove('ts-img-selected', 'ts-img-resizing'));
        const last = ce.lastChild;
        if (last && last.nodeName === 'BR') last.remove(); // 빈 줄 표시용
    });
    // 출력하지 않는 요소 (버튼·안내·삭제 칸)
    clone.querySelectorAll('.ts-no-print, .ts-attach-empty, .ts-img-del, col.ts-col-del, button').forEach(e => e.remove());
    // [수정] '5. 작업 이력 / 세부 메모'는 출력하지 않음 (위드온 등록 장비·기타 이슈 공통)
    clone.querySelectorAll('.ts-worklog').forEach(e => e.remove());
    // [수정] 첨부 자료는 항상 출력, 설명·이미지가 없으면 칸을 줄여 시트 바로 아래에 (새 페이지 안 씀)
    const attach = clone.querySelector('.ts-page-attach');
    if (attach) {
        attach.removeAttribute('tabindex');
        const hasImg = !!attach.querySelector('.ts-img-item');
        const note = Array.from(attach.querySelectorAll('.ts-static')).map(e => e.textContent.trim()).join('');
        if (!hasImg && !note) {
            attach.classList.add('ts-attach-compact');
        } else {
            // [추가] 내용이 있으면 PDF 인쇄 시 다음 장에서 시작 (페이지 나눔 전용 요소)
            const pageBreak = document.createElement('div');
            pageBreak.className = 'ts-page-break';
            attach.parentNode.insertBefore(pageBreak, attach);
        }
    }
    const wrap = document.createElement('div');
    wrap.className = 'ts-print';
    wrap.appendChild(clone);
    return wrap;
}

function getTroubleExportName() {
    const val = (key) => {
        const el = document.querySelector(`#trouble-sheet [data-sheet="${key}"]`);
        return el ? el.value.trim() : '';
    };
    const occur = (document.getElementById('trouble-modal-occur-date') || {}).value || '';
    const parts = ['Trouble', val('customer'), val('equip_name') || val('model'), occur.slice(0, 10)].filter(Boolean);
    return parts.join('_').replace(/[\\/:*?"<>|\s]+/g, '_');
}

// [추가] PDF 인쇄 시 섹션 제목이 페이지 끝에 홀로 남지 않게:
// 제목 + 표 머리줄·첫 내용 줄을 한 묶음(넘김 금지)으로 만들고 나머지 줄은 이어지는 표로 분리
function keepTroubleSectionTitles(node) {
    node.querySelectorAll('.ts-section').forEach(sec => {
        const table = sec.nextElementSibling;
        if (!table || table.tagName !== 'TABLE') return;
        const rows = Array.from(table.rows);
        if (!rows.length) return;
        let cut = rows.findIndex(r => r.querySelector('td'));
        cut = cut < 0 ? rows.length : cut + 1;
        const keep = document.createElement('div');
        keep.className = 'ts-keep-block';
        sec.parentNode.insertBefore(keep, sec);
        keep.appendChild(sec);
        if (cut >= rows.length) { keep.appendChild(table); return; }
        const head = table.cloneNode(false);
        const cg = table.querySelector('colgroup');
        if (cg) head.appendChild(cg.cloneNode(true));
        const body = document.createElement('tbody');
        rows.slice(0, cut).forEach(r => body.appendChild(r));
        head.appendChild(body);
        keep.appendChild(head);
        table.classList.add('ts-table-cont');
        // 이어지는 표 첫 줄 위 테두리는 겹치지 않게 제거
        Array.from(rows[cut].cells).forEach(c => { c.style.borderTop = '0'; });
    });
    return node;
}

function exportTroublePdf() {
    const node = buildTroubleExportNode();
    if (!node) return;
    keepTroubleSectionTitles(node);
    const cssLink = document.querySelector('link[href*="trouble_sheet.css"]');
    const cssHref = cssLink ? cssLink.href : '';
    const win = window.open('', '_blank', 'width=960,height=1000');
    if (!win) {
        alert('팝업이 차단되었습니다. 브라우저에서 이 사이트의 팝업을 허용해주세요.');
        return;
    }
    const title = getTroubleExportName();
    win.document.open();
    win.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
${cssHref ? `<link rel="stylesheet" href="${escapeHtml(cssHref)}">` : ''}
<style>
    @page { size: A4; margin: 10mm; }
    html, body { margin: 0; background: #fff; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: 'Malgun Gothic', sans-serif; }
    .ts-print .ts-sheet { max-width: none; width: 100%; }
    .ts-print .ts-pages { display: block !important; }
    .ts-print .ts-page-attach { display: block; margin-top: 0; }
    .ts-print .ts-page-attach.ts-attach-compact { margin-top: 16px; }
    .ts-print .ts-page-break { display: block; height: 0; margin: 0; padding: 0; border: 0; break-after: page; page-break-after: always; }
    .ts-print tr, .ts-print .ts-img-item { break-inside: avoid; page-break-inside: avoid; }
    .ts-print .ts-keep-block { break-inside: avoid; page-break-inside: avoid; }
    .ts-print .ts-section { break-after: avoid; page-break-after: avoid; }
</style></head><body>${node.outerHTML}</body></html>`);
    win.document.close();
    const doPrint = () => { win.focus(); win.print(); };
    if (win.document.readyState === 'complete') setTimeout(doPrint, 400);
    else win.addEventListener('load', () => setTimeout(doPrint, 400));
}

let troubleHtml2canvasLoading = null;
function loadTroubleHtml2canvas() {
    if (typeof window.html2canvas === 'function') return Promise.resolve();
    if (!troubleHtml2canvasLoading) {
        troubleHtml2canvasLoading = new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
            sc.onload = () => resolve();
            sc.onerror = () => { troubleHtml2canvasLoading = null; reject(new Error('이미지 변환 모듈을 불러오지 못했습니다.')); };
            document.head.appendChild(sc);
        });
    }
    return troubleHtml2canvasLoading;
}

async function renderTroubleImage() {
    await loadTroubleHtml2canvas();
    const node = buildTroubleExportNode();
    if (!node) throw new Error('시트를 찾을 수 없습니다.');
    // 화면 밖에서 출력 폭(900px)으로 렌더링
    const holder = document.createElement('div');
    holder.style.cssText = 'position: fixed; left: -10000px; top: 0; width: 900px; background: #fff; padding: 12px; box-sizing: content-box;';
    holder.appendChild(node);
    document.body.appendChild(holder);
    try {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        await new Promise(r => setTimeout(r, 50));
        const canvas = await window.html2canvas(holder, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true });
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('이미지 데이터를 생성하지 못했습니다.');
        return blob;
    } finally {
        holder.remove();
    }
}

async function copyTroubleImage(btn) {
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = '이미지 생성 중...';
    // 클립보드 권한 유지를 위해 클릭 시점에 바로 쓰기 요청
    const blobPromise = renderTroubleImage();
    try {
        if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
            showTroubleToast('시트 이미지가 복사되었습니다. (Ctrl+V로 붙여넣기)');
        } else {
            // 클립보드 이미지 쓰기 미지원 브라우저: 파일로 저장
            const blob = await blobPromise;
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${getTroubleExportName()}.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            showTroubleToast('클립보드 사용이 제한되어 이미지 파일로 저장했습니다.');
        }
    } catch (err) {
        const failed = await blobPromise.then(() => null, e => e);
        console.error('Trouble image copy failed:', err);
        alert('이미지 복사 중 오류가 발생했습니다: ' + ((failed || err).message || err));
    } finally {
        btn.disabled = false;
        btn.textContent = original;
    }
}

function showTroubleToast(msg) {
    let t = document.getElementById('trouble-toast');
    if (!t) {
        t = document.createElement('div');
        t.id = 'trouble-toast';
        t.style.cssText = 'position: fixed; left: 50%; bottom: 40px; transform: translateX(-50%); z-index: 30000; background: rgba(30, 35, 45, 0.95); color: #fff; padding: 10px 18px; border-radius: 6px; font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.4); pointer-events: none; transition: opacity 0.2s;';
        document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.style.opacity = '0'; }, 2500);
}

function setupTroubleExportEvents() {
    const pdfBtn = document.getElementById('btn-trouble-pdf');
    if (pdfBtn) pdfBtn.addEventListener('click', () => {
        const modal = document.getElementById('trouble-detail-modal');
        if (modal && modal.dataset.imagesLoaded === 'loading') { alert('이미지를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.'); return; }
        exportTroublePdf();
    });
    const copyBtn = document.getElementById('btn-trouble-copy-image');
    if (copyBtn) copyBtn.addEventListener('click', () => {
        const modal = document.getElementById('trouble-detail-modal');
        if (modal && modal.dataset.imagesLoaded === 'loading') { alert('이미지를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.'); return; }
        copyTroubleImage(copyBtn);
    });
}

// [추가] 이슈 내부 공유 버튼 상태 (공유 중이면 강조 표시)
function setTroubleShareButton(enabled, shared, by, at) {
    const btn = document.getElementById('btn-share-trouble');
    if (!btn) return;
    btn.disabled = !enabled;
    btn.classList.toggle('active', !!shared);
    btn.innerHTML = shared ? '📢 <span class="ts-share-word">이슈 </span>공유 중' : '📢 <span class="ts-share-word">이슈 </span>내부 공유';
    if (!enabled) btn.title = '저장한 Trouble 이력만 공유할 수 있습니다.';
    else if (shared) btn.title = `Home 'Trouble 이슈 공유'에 공유 중${at ? ` (${at}${by ? ` · ${by}` : ''})` : ''}\n누르면 공유를 해제합니다.`;
    else btn.title = "Home 운영관리 'Trouble 이슈 공유' 카드에 공유";
}

function setupTroubleShareEvent() {
    const btn = document.getElementById('btn-share-trouble');
    if (!btn) return;
    btn.addEventListener('click', () => {
        const modal = document.getElementById('trouble-detail-modal');
        const id = modal.dataset.troubleId;
        const src = modal.dataset.source;
        if (!id || (src !== 'trouble' && src !== 'etc')) return;
        const toShare = !btn.classList.contains('active');
        if (toShare && !checkTroubleImagesReady()) return;
        const msg = toShare
            ? "이 Trouble 이력을 Home 운영관리 'Trouble 이슈 공유'에 공유하시겠습니까?\n\n지금 입력한 내용이 먼저 저장되고, 저장·공유한 사람과 시각이 기록됩니다."
            : "'Trouble 이슈 공유'에서 공유를 해제하시겠습니까?";
        if (!confirm(msg)) return;
        btn.disabled = true;
        // [수정] 공유 전에 현재 입력 내용 저장 (이슈 내용 등을 저장하지 않고 공유하는 것 방지)
        const canSave = !isCurrentTroubleRegistered() || !!troubleEditSession; // [수정] 등록된 Trouble은 수정 시간 안에서만 저장
        const before = (toShare && canSave) ? saveTroubleDetail({ keepOpen: true }) : Promise.resolve(true);
        before
            .then(saved => {
                if (!saved) throw new Error('저장하지 못해 공유하지 않았습니다.');
                return fetch('/api/trouble/share', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
                    body: JSON.stringify({ id: id, shared: toShare })
                });
            })
            .then(res => res.json())
            .then(json => {
                if (json.status !== 'success') throw new Error(json.message || '공유 처리 실패');
                const d = json.data || {};
                const t = findTroubleItem(id, src);
                if (t) { t.is_shared = d.is_shared; t.shared_by = d.shared_by; t.shared_at = d.shared_at; }
                setTroubleShareButton(true, d.is_shared, d.shared_by, d.shared_at);
                if (isTroubleListPage()) applyTroubleFilter(); // [추가] 목록의 공유 표시 갱신
                if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares(); // Home 공유 카드 갱신
                alert(d.is_shared ? '저장 후 이슈 내부 공유되었습니다.' : '공유를 해제했습니다.');
            })
            .catch(err => {
                console.error(err);
                setTroubleShareButton(true, !toShare);
                alert('공유 처리 중 오류가 발생했습니다.\n' + (err.message || ''));
            });
    });
}

// [추가] /trouble?open=<id> 로 들어오면 해당 Trouble 상세 정보를 한 번 열기
let troubleOpenFromQueryDone = false;
// [수정] 주소로 넘어온 경우 Trouble 상세 정보 열기
//  - ?open=ID : Home 'Trouble 이슈 공유' 등에서 해당 Trouble 바로 열기
//  - ?work=ID(&orig=원본작업ID) : 작업 상세 정보 'Trouble 이력 작성'
//      그 작업으로 작성한 Trouble(예전 기록 포함)이 있으면 열고, 없으면 새로 등록 + 작업 내용 불러오기
function openTroubleFromQueryOnce() {
    if (troubleOpenFromQueryDone) return;
    troubleOpenFromQueryDone = true;
    const params = new URLSearchParams(window.location.search);
    const openId = params.get('open');
    const workId = params.get('work');
    const origId = params.get('orig');
    if (openId) {
        const t = findTroubleItem(openId, 'etc');
        if (t) openTroubleModal('edit', t.id, 'etc');
        else alert('Trouble 이력을 찾을 수 없습니다. (삭제되었을 수 있습니다.)');
        return;
    }
    if (!workId) return;
    openTroubleForWorkLoaded(workId, origId);
}

// [추가] 작업에서 Trouble 열기: 그 작업으로 작성한 Trouble이 있으면 열고, 없으면 새로 등록 + 작업 내용 불러오기
function openTroubleForWorkLoaded(workId, origId) {
    const existing = [workId, origId].filter(Boolean).map(id => findTroubleItem(id, 'etc')).find(Boolean)
        || allEtcIssues.find(t => parseSheetData(t.sheet_data).work_ref === String(workId));
    if (existing) {
        openTroubleModal('edit', existing.id, 'etc');
        return;
    }
    openTroubleModal('add', null, 'etc');
    equipWorkCache = null; // 방금 완료한 작업도 포함되도록 작업 목록 새로 받기
    Promise.all([fetchEquipWorks(), loadEtcEquipList()]).then(([works]) => {
        const w = (works || []).find(x => String(x.id) === String(workId));
        if (!w) {
            alert('작업 내용을 찾을 수 없습니다. [장비 작업 불러오기]로 선택해 주세요.');
            return;
        }
        renderEtcSiteOptions(etcEquipListCache || []);
        applyEquipWork(w);
        const ref = etcSheetField('work_ref');
        if (ref) ref.value = String(w.id);
    }).catch(err => console.error(err));
}

// [추가] 다른 화면(Home 등)의 작업 상세 정보 [Trouble 등록]: 이동하지 않고 그 자리에서 Trouble 창 열기
window.openTroubleForWork = function (workId, origId) {
    if (!document.getElementById('trouble-detail-modal')) return false;
    fetchEtcIssues().then(() => openTroubleForWorkLoaded(workId, origId));
    return true;
};

// [수정] 최종 수정 표시 위치: 위드온 등록 장비·기타 이슈 모두 창 제목 줄(제목 오른쪽, 닫기 버튼 왼쪽)
function placeTroubleUpdatedInfo() {
    const el = document.getElementById('trouble-modal-updated');
    if (!el) return;
    const header = document.querySelector('#trouble-detail-modal .modal-header');
    const closeBtn = document.getElementById('btn-close-trouble-modal');
    if (header && closeBtn && el.parentNode !== header) header.insertBefore(el, closeBtn);
    el.classList.add('ts-updated-header');
}

// [추가] 상세 정보 창 오른쪽 위 최종 수정일 · 수정자 표시
function setTroubleUpdatedInfo(at, by) {
    const el = document.getElementById('trouble-modal-updated');
    if (!el) return;
    if (at) {
        el.textContent = `최종 수정 : ${at}${by ? ` (${by})` : ''}`;
        el.title = '마지막으로 저장한 시각과 사람';
    } else {
        el.textContent = '최종 수정 : -';
        el.title = '아직 Trouble 상세 정보에서 저장한 이력이 없습니다.';
    }
}

function fetchTroubleImages(id, source) {
    const url = `/api/trouble/images?id=${encodeURIComponent(id)}&source=${encodeURIComponent(source || 'trouble')}`;
    return fetch(url, { headers: { 'X-CSRFToken': getCookie('csrf_token') } })
        .then(res => res.json())
        .then(json => {
            if (json.status !== 'success') throw new Error(json.message || 'image load fail');
            return json.data || {};
        });
}

function setTroubleImagesState(state) {
    const modal = document.getElementById('trouble-detail-modal');
    const btnSave = document.getElementById('btn-save-trouble');
    if (modal) modal.dataset.imagesLoaded = state;
    if (btnSave) {
        btnSave.disabled = state === 'loading';
        btnSave.textContent = state === 'loading' ? '이미지 불러오는 중...' : '저장';
    }
    // [수정] 이미지를 다 받은 뒤 단계에 맞는 버튼으로 다시 표시 (등록 후 [수정], 수정 중 [저장] 등)
    if (state !== 'loading') updateTroubleRegisterButtons();
}

function loadTroubleImages(id, source) {
    const seq = ++troubleImageRequestSeq;
    setTroubleImagesState('loading');
    fetchTroubleImages(id, source)
        .then(data => {
            if (seq !== troubleImageRequestSeq) return; // 그 사이 다른 이력을 열었으면 무시
            const modal = document.getElementById('trouble-detail-modal');
            currentTroubleImageBase64 = data.image_data || '';
            renderSheetImages(data.sheet_images && typeof data.sheet_images === 'object' ? data.sheet_images : {});
            // 예전 사진 첨부(image_data)는 시트를 한 번 저장하기 전까지 첨부 자료에 표시
            if (currentTroubleImageBase64 && !(modal && modal.dataset.attachMigrated === '1')) {
                const list = getAttachImageList();
                if (list && /^data:image\/(png|jpeg|jpg);base64,/.test(currentTroubleImageBase64)) addSheetImage(list, currentTroubleImageBase64);
            }
            setTroubleImagesState('1');
        })
        .catch(err => {
            if (seq !== troubleImageRequestSeq) return;
            console.error('Trouble image load error:', err);
            setTroubleImagesState('error');
        });
}

function collectTroubleSheet() {
    const out = {};
    document.querySelectorAll('#trouble-sheet [data-sheet]').forEach(el => {
        out[el.dataset.sheet] = el.value.trim();
    });
    out.consults = [];
    document.querySelectorAll('#trouble-consult-tbody tr').forEach(tr => {
        const row = {
            date: (tr.querySelector('[data-consult="date"]') || {}).value || '',
            target: ((tr.querySelector('[data-consult="target"]') || {}).value || '').trim(),
            content: ((tr.querySelector('[data-consult="content"]') || {}).value || '').trim()
        };
        if (row.date || row.target || row.content) out.consults.push(row);
    });
    out.images = collectSheetImages();
    out.image_pos = collectSheetImagePositions(); // [추가] 글 사이 이미지 위치
    out.image_w = collectSheetImageWidths(); // [추가] 이미지 크기
    out.attach_migrated = true; // 예전 사진 첨부(image_data)를 첨부 자료로 옮겨 저장했음 표시
    return out;
}

/* --------------------------------------------------------------------------
   [추가] 이상 현상 / 조치내용 칸 이미지 붙여넣기 (캡처 이미지용)
   - 형식: PNG, JPG만 / 1장 최대 1MB / 칸당 최대 5장 / 시트 전체 최대 10MB
   -------------------------------------------------------------------------- */
const SHEET_IMG_TYPES = ['image/png', 'image/jpeg'];
const SHEET_IMG_MAX_BYTES = 1024 * 1024; // [수정] 1장 최대 1MB
const SHEET_IMG_MAX_PER_FIELD = 5;
const SHEET_IMG_MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const SHEET_IMG_FIELD_BY_ID = {
    'trouble-modal-situation': 'situation',
    'trouble-modal-symptom': 'symptom',
    'trouble-modal-cause': 'cause',
    'trouble-modal-action-taken': 'measure',
    'trouble-modal-preventive': 'prevent'
};

const SHEET_IMG_MAX_ATTACH = 10; // 첨부 자료 페이지는 최대 10장

function getSheetImageKey(textarea) {
    if (!textarea) return '';
    return textarea.dataset.imgKey || SHEET_IMG_FIELD_BY_ID[textarea.id] || textarea.dataset.sheet || '';
}

function getSheetImageMax(list) {
    return (list && list.dataset.imgKey === 'attach') ? SHEET_IMG_MAX_ATTACH : SHEET_IMG_MAX_PER_FIELD;
}

function getSheetEditor(key) {
    return document.querySelector(`#trouble-sheet .ts-ce[data-img-key="${key}"]`);
}

function getAttachImageList() {
    ensureSheetImageLists();
    return getSheetEditor('attach');
}

/* --------------------------------------------------------------------------
   [수정] 글 사이 이미지 넣기 (한 입력창 안에서 커서 위치에 이미지)
   - 이미지 칸은 글과 이미지를 함께 넣는 입력창(.ts-ce, contenteditable)으로 표시
   - 원래 textarea 는 숨겨 두고, value 는 입력창의 글 전체를 읽고 쓰도록 바꿔 둠
     (기존 코드에서 칸 값을 읽고 넣는 부분은 그대로 동작, 다른 화면에서 쓰는 글 값도 그대로)
   - 이미지 위치는 글자 위치(앞쪽 글자 수)로 저장 (sheet_data.image_pos), 위치가 없으면 맨 아래
   -------------------------------------------------------------------------- */
const NATIVE_TEXTAREA_VALUE = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
function nativeTextValue(el) { return NATIVE_TEXTAREA_VALUE.get.call(el); }

let sheetImagePosStash = {};   // 불러온 시트의 이미지 위치 (fillTroubleSheet 에서 받아 둠)
let sheetImageWidthStash = {}; // [추가] 불러온 시트의 이미지 크기 (칸 너비 대비 %, 없으면 원본 크기)
let lastSheetCaret = null;     // 마지막 커서 위치 { key, pos, before }

function isSheetMobile() {
    return window.matchMedia && window.matchMedia('(max-width: 950px)').matches;
}

// 이미지를 넣을 수 있는 칸마다 입력창을 만들어 둠 (2번·3번 구간, 첨부 자료)
function ensureSheetImageLists() {
    document.querySelectorAll('#trouble-sheet .ts-img-enabled textarea:not(.ts-ce-src)').forEach(t => {
        const key = getSheetImageKey(t);
        if (!key) return;
        const initial = nativeTextValue(t);
        const ce = document.createElement('div');
        ce.className = 'ts-input ts-area ts-ce';
        ce.contentEditable = isTroubleSheetLocked() ? 'false' : 'true';
        ce.spellcheck = false;
        ce.dataset.imgKey = key;
        ce.dataset.placeholder = t.placeholder || '내용 입력 · 캡처 이미지 첨부(PNG/JPG, 1MB 이하)';
        const rows = parseInt(t.getAttribute('rows') || '1', 10);
        ce.style.minHeight = (Math.max(26, rows * 20 + 8) + 2) + 'px';
        t.classList.add('ts-ce-src');
        t.style.display = 'none';
        t.insertAdjacentElement('afterend', ce);
        t._ce = ce;
        ce._src = t;
        Object.defineProperty(t, 'value', {
            configurable: true,
            get() { return readSheetFlow(ce).text; },
            set(v) { renderSheetFlow(ce, v == null ? '' : String(v), readSheetFlow(ce).imgs); }
        });
        renderSheetFlow(ce, initial, []);

        // 줄바꿈은 글자(\n)로, 붙여넣은 글은 서식 없이
        ce.addEventListener('beforeinput', (e) => {
            if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
                e.preventDefault();
                insertSheetPlainText('\n');
            }
        });
        ce.addEventListener('input', () => updateSheetEditorEmpty(ce));

        // [추가] 모바일: 칸마다 사진 파일 첨부 아이콘 버튼 (첨부 자료 페이지는 제목 줄 버튼 사용)
        if (key !== 'attach' && t.parentNode && !t.parentNode.querySelector(`.ts-img-add[data-img-key="${key}"]`)) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ts-img-add ts-no-print';
            btn.dataset.imgKey = key;
            btn.title = '사진 파일 첨부 (PNG/JPG, 1MB 이하)';
            btn.setAttribute('aria-label', '사진 파일 첨부');
            btn.textContent = '📷';
            t.parentNode.classList.add('ts-img-cell');
            t.parentNode.appendChild(btn);
        }
    });
}

// 잠금(등록 후 [수정] 전)에 맞춰 입력창 편집 가능 여부
function syncSheetEditorsLock() {
    const locked = isTroubleSheetLocked();
    document.querySelectorAll('#trouble-sheet .ts-ce').forEach(ce => { ce.contentEditable = locked ? 'false' : 'true'; });
}

function updateSheetEditorEmpty(ce) {
    ce.classList.toggle('ts-ce-empty', !ce.querySelector('.ts-img-item') && !readSheetFlow(ce).text);
}

function insertSheetPlainText(text) {
    if (document.execCommand && document.execCommand('insertText', false, text)) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    r.deleteContents();
    const node = document.createTextNode(text);
    r.insertNode(node);
    r.setStartAfter(node);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
}

// 입력창(또는 그 일부) 안의 글과 이미지 위치 읽기
// stripTail: 맨 끝 <br>(빈 줄 표시용)은 글자로 치지 않음
function extractSheetFlow(root, stripTail) {
    let text = '';
    const imgs = [];
    let tailBr = false;
    const walk = (node) => {
        Array.from(node.childNodes).forEach(ch => {
            if (ch.nodeType === 3) {
                const d = ch.data.replace(/ /g, ' ').replace(/​/g, '');
                if (d) { text += d; tailBr = false; }
            } else if (ch.nodeType === 1) {
                if (ch.classList.contains('ts-img-item')) {
                    const img = ch.querySelector('img');
                    if (img) imgs.push({ src: img.getAttribute('src'), pos: text.length, w: ch.dataset.w ? Number(ch.dataset.w) : null });
                    tailBr = false;
                } else if (ch.tagName === 'BR') {
                    text += '\n';
                    tailBr = true;
                } else {
                    // 다른 프로그램에서 붙여넣은 문단(div·p 등)은 줄바꿈으로
                    if (/^(DIV|P|LI|H[1-6]|TR)$/.test(ch.tagName) && text && !text.endsWith('\n')) { text += '\n'; tailBr = false; }
                    walk(ch);
                }
            }
        });
    };
    walk(root);
    if (stripTail && tailBr) text = text.slice(0, -1);
    imgs.forEach(x => { if (x.pos > text.length) x.pos = text.length; });
    return { text, imgs };
}

function readSheetFlow(ce) {
    return extractSheetFlow(ce, true);
}

function setSheetImageWidth(item, w) {
    const v = Number(w);
    if (w != null && Number.isFinite(v) && v > 0) {
        const pct = Math.max(5, Math.min(100, Math.round(v * 10) / 10));
        item.dataset.w = String(pct);
        item.style.width = pct + '%';
        item.classList.add('ts-img-sized');
    } else {
        delete item.dataset.w;
        item.style.width = '';
        item.classList.remove('ts-img-sized');
    }
}

function buildSheetImageItem(dataUrl, w) {
    const item = document.createElement('div');
    item.className = 'ts-img-item';
    item.contentEditable = 'false';
    const img = document.createElement('img');
    img.src = dataUrl;
    img.alt = '첨부 이미지';
    img.draggable = false;
    item.appendChild(img);
    setSheetImageWidth(item, w);
    // [추가] 크기 조절 손잡이 (네 모서리, 가로·세로 비율 유지)
    ['nw', 'ne', 'sw', 'se'].forEach(dir => {
        const h = document.createElement('span');
        h.className = `ts-img-handle ts-img-handle-${dir} ts-no-print`;
        h.dataset.dir = dir;
        item.appendChild(h);
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ts-img-del ts-no-print';
    del.title = '이미지 삭제';
    del.textContent = '✕';
    del.addEventListener('click', () => {
        if (!confirm('이 이미지를 삭제하시겠습니까?')) return;
        const ce = item.closest('.ts-ce');
        item.remove();
        if (ce) {
            const st = readSheetFlow(ce); // 빈 줄 표시 등 다시 정리
            renderSheetFlow(ce, st.text, st.imgs);
        }
        setTroubleDirty(true);
    });
    item.appendChild(del);
    return item;
}

// 글 + 이미지 위치로 입력창 다시 그리기. focusIdx: 이 이미지 요소를 돌려줌 (커서를 그 뒤로)
function renderSheetFlow(ce, text, imgs, focusIdx) {
    const sorted = imgs
        .map((x, i) => ({ src: x.src, w: x.w, pos: Math.max(0, Math.min(text.length, Math.floor(Number(x.pos)) || 0)), i }))
        .sort((a, b) => a.pos - b.pos || a.i - b.i);
    ce.innerHTML = '';
    let cursor = 0;
    let hitItem = null;
    sorted.forEach(x => {
        if (x.pos > cursor) ce.appendChild(document.createTextNode(text.slice(cursor, x.pos)));
        cursor = x.pos;
        const item = buildSheetImageItem(x.src, x.w);
        ce.appendChild(item);
        if (x.i === focusIdx) hitItem = item;
    });
    if (cursor < text.length) ce.appendChild(document.createTextNode(text.slice(cursor)));
    // 끝이 줄바꿈이거나 이미지면 그 뒤에 커서를 둘 수 있도록 빈 줄 표시
    const last = ce.lastChild;
    if (last && (text.endsWith('\n') || (last.classList && last.classList.contains('ts-img-item')))) {
        ce.appendChild(document.createElement('br'));
    }
    updateSheetEditorEmpty(ce);
    return hitItem;
}

// 지금 커서 위치 (입력창 안이면 { key, pos, before })
function getSheetCaretInfo(ce) {
    const sel = window.getSelection();
    if (!ce || !sel || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    return sheetCaretInfoAt(ce, r.startContainer, r.startOffset);
}

// 입력창 안 한 지점(node, offset)의 글자 위치·앞쪽 이미지 수
function sheetCaretInfoAt(ce, node, offset) {
    if (!ce || !node || !ce.contains(node)) return null;
    const pre = document.createRange();
    pre.selectNodeContents(ce);
    try { pre.setEnd(node, offset); } catch (err) { return null; }
    const st = extractSheetFlow(pre.cloneContents(), false);
    return { key: ce.dataset.imgKey, pos: st.text.length, before: st.imgs.length };
}

/* [추가] 이미지 끌어서 옮기기
   - PC: 이미지를 마우스로 끌면 이동 (같은 칸 안 다른 위치 / 다른 칸)
   - 모바일: 이미지를 잠깐 꾹 누른 뒤 끌기 (그냥 끌면 화면 스크롤)
   - 놓을 위치는 파란 세로줄로 표시, 크기(%)는 그대로 유지 */
function sheetRangeFromPoint(x, y) {
    if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
    if (document.caretPositionFromPoint) {
        const p = document.caretPositionFromPoint(x, y);
        if (!p) return null;
        const r = document.createRange();
        r.setStart(p.offsetNode, p.offset);
        r.collapse(true);
        return r;
    }
    return null;
}

// 놓을 위치 찾기: { ce, node, offset }
function sheetDropAt(x, y, dragItem) {
    const el = document.elementFromPoint(x, y);
    const ce = el && el.closest ? el.closest('#trouble-sheet .ts-ce') : null;
    if (!ce) return null;
    const r = document.createRange();
    const overItem = el.closest('.ts-img-item');
    if (overItem) {
        // 이미지 위: 위쪽 절반이면 그 앞, 아래쪽 절반이면 그 뒤
        const rect = overItem.getBoundingClientRect();
        if (y < rect.top + rect.height / 2) r.setStartBefore(overItem); else r.setStartAfter(overItem);
    } else {
        const cr = sheetRangeFromPoint(x, y);
        const cnode = cr && cr.startContainer;
        const cel = cnode && (cnode.nodeType === 1 ? cnode : cnode.parentElement);
        if (cr && ce.contains(cnode) && !(cel && cel.closest('.ts-img-item'))) {
            r.setStart(cnode, cr.startOffset);
        } else if (cel && ce.contains(cel) && cel.closest('.ts-img-item')) {
            r.setStartAfter(cel.closest('.ts-img-item'));
        } else {
            r.selectNodeContents(ce);
            r.collapse(false); // 칸 빈 곳: 맨 끝
        }
    }
    r.collapse(true);
    if (dragItem && dragItem.contains(r.startContainer)) return null;
    return { ce, node: r.startContainer, offset: r.startOffset };
}

// 놓을 위치 표시용 좌표 (잠깐 넣었다 빼는 표시용 글자로 위치 계산)
function sheetDropRect(drop) {
    const r = document.createRange();
    r.setStart(drop.node, drop.offset);
    r.collapse(true);
    const probe = document.createElement('span');
    probe.textContent = '​';
    r.insertNode(probe);
    const rect = probe.getBoundingClientRect();
    const parent = probe.parentNode;
    probe.remove();
    if (parent) parent.normalize();
    return rect;
}

function moveSheetImage(item, tce, at) {
    const sce = item.closest('.ts-ce');
    if (!sce || !tce || !at) return;
    const idx = Array.from(sce.querySelectorAll('.ts-img-item')).indexOf(item);
    if (idx < 0) return;
    let el = null;
    if (sce === tce) {
        const st = readSheetFlow(sce);
        const moved = st.imgs.splice(idx, 1)[0];
        const before = Math.max(0, Math.min(st.imgs.length, at.before > idx ? at.before - 1 : at.before));
        moved.pos = Math.max(0, Math.min(st.text.length, at.pos));
        st.imgs.splice(before, 0, moved);
        el = renderSheetFlow(sce, st.text, st.imgs, before);
    } else {
        const max = getSheetImageMax(tce);
        if (tce.querySelectorAll('.ts-img-item').length >= max) {
            alert(`이미지는 이 영역에 최대 ${max}장까지 넣을 수 있습니다.`);
            return;
        }
        const s1 = readSheetFlow(sce);
        const moved = s1.imgs.splice(idx, 1)[0];
        renderSheetFlow(sce, s1.text, s1.imgs);
        const s2 = readSheetFlow(tce);
        const before = Math.max(0, Math.min(s2.imgs.length, at.before));
        moved.pos = Math.max(0, Math.min(s2.text.length, at.pos));
        s2.imgs.splice(before, 0, moved);
        el = renderSheetFlow(tce, s2.text, s2.imgs, before);
    }
    if (el) el.classList.add('ts-img-selected');
    setTroubleDirty(true);
}

function setupSheetImageMove(sheet) {
    let mv = null;
    const scroller = sheet.closest('.ts-body') || sheet.parentNode;

    const cleanup = () => {
        if (!mv) return;
        clearTimeout(mv.timer);
        if (mv.ghost) mv.ghost.remove();
        if (mv.marker) mv.marker.remove();
        mv.item.classList.remove('ts-img-moving');
        document.body.classList.remove('ts-img-dragging');
        mv = null;
    };
    const update = (x, y) => {
        mv.lx = x;
        mv.ly = y;
        if (!mv.active) return;
        mv.ghost.style.left = (x + 10) + 'px';
        mv.ghost.style.top = (y + 10) + 'px';
        // 창 위·아래 끝 근처면 자동 스크롤
        if (scroller) {
            const sr = scroller.getBoundingClientRect();
            if (y < sr.top + 40) scroller.scrollTop -= 12;
            else if (y > sr.bottom - 40) scroller.scrollTop += 12;
        }
        const drop = sheetDropAt(x, y, mv.item);
        mv.drop = drop;
        if (!drop) { mv.marker.style.display = 'none'; return; }
        const rect = sheetDropRect(drop);
        const ceRect = drop.ce.getBoundingClientRect();
        mv.marker.style.display = 'block';
        mv.marker.style.left = ((rect.height ? rect.left : ceRect.left + 8) - 1) + 'px';
        mv.marker.style.top = (rect.height ? rect.top : ceRect.top + 4) + 'px';
        mv.marker.style.height = Math.max(18, rect.height || 20) + 'px';
    };
    const start = () => {
        if (!mv || mv.active) return;
        mv.active = true;
        mv.item.classList.add('ts-img-moving');
        document.body.classList.add('ts-img-dragging');
        const img = mv.item.querySelector('img');
        const g = document.createElement('img');
        g.className = 'ts-drag-ghost';
        g.src = img ? img.getAttribute('src') : '';
        g.style.width = Math.min(mv.item.getBoundingClientRect().width, 180) + 'px';
        document.body.appendChild(g);
        mv.ghost = g;
        const m = document.createElement('div');
        m.className = 'ts-drop-marker';
        m.style.display = 'none';
        document.body.appendChild(m);
        mv.marker = m;
        if (mv.touch && navigator.vibrate) { try { navigator.vibrate(15); } catch (e) { } }
        update(mv.lx, mv.ly);
    };

    sheet.addEventListener('pointerdown', (e) => {
        const item = e.target.closest ? e.target.closest('.ts-ce .ts-img-item') : null;
        if (!item || isTroubleSheetLocked() || e.target.closest('.ts-img-handle, .ts-img-del')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        cleanup();
        const touch = e.pointerType !== 'mouse';
        if (!touch) e.preventDefault(); // 마우스: 글 선택·커서 이동 대신 이미지 끌기
        mv = { item, id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, touch, active: false };
        if (touch) mv.timer = setTimeout(start, 350); // 모바일: 꾹 누르면 끌기 시작
    });
    document.addEventListener('pointermove', (e) => {
        if (!mv || e.pointerId !== mv.id) return;
        if (!mv.active) {
            const dist = Math.hypot(e.clientX - mv.x, e.clientY - mv.y);
            if (mv.touch) { if (dist > 10) cleanup(); return; } // 꾹 누르기 전에 움직이면 스크롤
            if (dist < 5) return;
            mv.lx = e.clientX;
            mv.ly = e.clientY;
            start();
            return;
        }
        e.preventDefault();
        update(e.clientX, e.clientY);
    });
    document.addEventListener('pointerup', (e) => {
        if (!mv || e.pointerId !== mv.id) return;
        if (!mv.active) { cleanup(); return; }
        const drop = sheetDropAt(e.clientX, e.clientY, mv.item) || mv.drop;
        const item = mv.item;
        cleanup();
        if (drop) moveSheetImage(item, drop.ce, sheetCaretInfoAt(drop.ce, drop.node, drop.offset));
    });
    document.addEventListener('pointercancel', (e) => { if (mv && e.pointerId === mv.id) cleanup(); });
    // 끄는 중에는 화면 스크롤·길게 누르기 메뉴·기본 끌기 막기
    document.addEventListener('touchmove', (e) => { if (mv && mv.active) e.preventDefault(); }, { passive: false });
    sheet.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.ts-ce .ts-img-item')) e.preventDefault(); });
    sheet.addEventListener('dragstart', (e) => { if (e.target.closest && e.target.closest('.ts-ce')) e.preventDefault(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mv && mv.active) cleanup(); });
}

function placeCaretAfter(node) {
    const sel = window.getSelection();
    if (!sel) return;
    const r = document.createRange();
    r.setStartAfter(node);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
}

// 커서 위치(at)에 이미지 넣기 (at 이 없으면 맨 아래)
function insertSheetImages(ce, srcs, at) {
    if (!ce || !srcs.length) return;
    const st = readSheetFlow(ce);
    let caretAbs = st.text.length;
    let before = st.imgs.length;
    if (at && at.key === ce.dataset.imgKey) {
        caretAbs = Math.max(0, Math.min(st.text.length, at.pos));
        before = Math.max(0, Math.min(st.imgs.length, at.before));
    }
    const added = srcs.map(src => ({ src, pos: caretAbs, w: null }));
    const imgs = st.imgs.slice(0, before).concat(added, st.imgs.slice(before));
    const item = renderSheetFlow(ce, st.text, imgs, before + added.length - 1);
    lastSheetCaret = { key: ce.dataset.imgKey, pos: caretAbs, before: before + added.length }; // 이어서 넣으면 방금 넣은 이미지 뒤에
    if (item && !isSheetMobile()) {
        ce.focus();
        placeCaretAfter(item);
    }
    setTroubleDirty(true);
}

// 커서 위치 기억 (사진 첨부 버튼을 누르면 입력창에서 커서가 빠지므로)
function rememberSheetCaret() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const node = sel.getRangeAt(0).startContainer;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const ce = el && el.closest ? el.closest('#trouble-sheet .ts-ce') : null;
    if (!ce) return;
    const info = getSheetCaretInfo(ce);
    if (info) lastSheetCaret = info;
}

function getSheetCaretFor(key) {
    return (lastSheetCaret && lastSheetCaret.key === key) ? lastSheetCaret : null;
}

// [추가] 모바일: 칸별 사진 파일 첨부 (숨긴 파일 선택 칸 하나를 같이 사용)
let sheetImageTargetKey = '';
function setupSheetImageFileButtons(sheet) {
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'trouble-field-image';
    input.accept = '.jpg, .jpeg, .png, image/png, image/jpeg';
    input.multiple = true;
    input.style.display = 'none';
    sheet.parentNode.appendChild(input);

    sheet.addEventListener('click', (e) => {
        const btn = e.target.closest ? e.target.closest('.ts-img-add') : null;
        if (!btn || isTroubleSheetLocked()) return;
        sheetImageTargetKey = btn.dataset.imgKey || '';
        input.click();
    });
    input.addEventListener('change', function () {
        const files = Array.from(this.files || []);
        this.value = '';
        if (!files.length || !sheetImageTargetKey || isTroubleSheetLocked()) return;
        ensureSheetImageLists();
        const ce = getSheetEditor(sheetImageTargetKey);
        if (ce) addSheetImageFiles(files, ce, getSheetCaretFor(sheetImageTargetKey));
    });
}

/* [추가] 이미지 크기 조절 (파워포인트처럼: 이미지를 누르면 선택, 모서리 손잡이를 끌어 크기 변경)
   - 크기는 칸 너비 대비 % 로 저장 (모바일·PDF에서도 같은 비율) */
function setupSheetImageResize(sheet) {
    const select = (item) => {
        sheet.querySelectorAll('.ts-img-item.ts-img-selected').forEach(x => { if (x !== item) x.classList.remove('ts-img-selected'); });
        if (item) item.classList.add('ts-img-selected');
    };
    document.addEventListener('pointerdown', (e) => {
        const item = e.target.closest ? e.target.closest('#trouble-sheet .ts-img-item') : null;
        if (!item || isTroubleSheetLocked()) { select(null); return; }
        select(item);
    });

    let drag = null;
    sheet.addEventListener('pointerdown', (e) => {
        const h = e.target.closest ? e.target.closest('.ts-img-handle') : null;
        if (!h || isTroubleSheetLocked()) return;
        const item = h.closest('.ts-img-item');
        const box = item && item.parentNode;
        if (!box) return;
        e.preventDefault();
        e.stopPropagation();
        const cs = getComputedStyle(box);
        const boxW = box.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
        drag = { item, h, dir: h.dataset.dir, x: e.clientX, w: item.getBoundingClientRect().width, boxW: Math.max(50, boxW) };
        try { h.setPointerCapture(e.pointerId); } catch (err) { }
        item.classList.add('ts-img-resizing');
    });
    sheet.addEventListener('pointermove', (e) => {
        if (!drag) return;
        e.preventDefault();
        const dx = e.clientX - drag.x;
        const sign = (drag.dir === 'nw' || drag.dir === 'sw') ? -1 : 1; // 왼쪽 손잡이는 왼쪽으로 끌면 커짐
        const px = Math.max(40, Math.min(drag.boxW, drag.w + dx * sign));
        setSheetImageWidth(drag.item, px / drag.boxW * 100);
    });
    const end = () => {
        if (!drag) return;
        drag.item.classList.remove('ts-img-resizing');
        drag = null;
        setTroubleDirty(true);
    };
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
    // 이미지 더블클릭: 원본 크기로 되돌리기
    sheet.addEventListener('dblclick', (e) => {
        const item = e.target.closest ? e.target.closest('.ts-img-item') : null;
        if (!item || isTroubleSheetLocked() || !item.dataset.w) return;
        setSheetImageWidth(item, null);
        setTroubleDirty(true);
    });
}

function dataUrlBytes(dataUrl) {
    const i = String(dataUrl || '').indexOf(',');
    if (i < 0) return 0;
    return Math.floor((dataUrl.length - i - 1) * 3 / 4);
}

function getSheetImagesTotalBytes() {
    let total = 0;
    document.querySelectorAll('#trouble-sheet .ts-img-item img').forEach(img => { total += dataUrlBytes(img.getAttribute('src')); });
    return total;
}

// 맨 아래에 이미지 1장 추가 (예전 사진 첨부 표시용)
function addSheetImage(ce, dataUrl) {
    if (!ce) return;
    const st = readSheetFlow(ce);
    st.imgs.push({ src: dataUrl, pos: st.text.length, w: null });
    renderSheetFlow(ce, st.text, st.imgs);
}

function renderSheetImages(images) {
    ensureSheetImageLists();
    const posMap = sheetImagePosStash || {};
    const wMap = sheetImageWidthStash || {};
    document.querySelectorAll('#trouble-sheet .ts-ce').forEach(ce => {
        const key = ce.dataset.imgKey;
        const text = readSheetFlow(ce).text;
        const arr = Array.isArray(images[key]) ? images[key] : [];
        const pos = Array.isArray(posMap[key]) ? posMap[key] : [];
        const ws = Array.isArray(wMap[key]) ? wMap[key] : [];
        const imgs = [];
        arr.forEach((src, i) => {
            if (typeof src !== 'string' || !/^data:image\/(png|jpeg);base64,/.test(src)) return;
            const p = pos[i] == null ? NaN : Number(pos[i]);
            imgs.push({ src, pos: Number.isFinite(p) ? p : text.length, w: ws[i] == null ? null : Number(ws[i]) }); // 위치가 없으면 맨 아래 (예전 시트)
        });
        renderSheetFlow(ce, text, imgs);
    });
}

function collectSheetImages() {
    const out = {};
    document.querySelectorAll('#trouble-sheet .ts-ce').forEach(ce => {
        const arr = Array.from(ce.querySelectorAll('.ts-img-item img')).map(img => img.getAttribute('src'));
        if (arr.length) out[ce.dataset.imgKey] = arr;
    });
    return out;
}

// [추가] 이미지 크기 (칸 너비 대비 %, 원본 크기는 null)
function collectSheetImageWidths() {
    const out = {};
    document.querySelectorAll('#trouble-sheet .ts-ce').forEach(ce => {
        const items = Array.from(ce.querySelectorAll('.ts-img-item'));
        if (items.some(it => it.dataset.w)) out[ce.dataset.imgKey] = items.map(it => it.dataset.w ? Number(it.dataset.w) : null);
    });
    return out;
}

// [추가] 이미지 위치 (저장되는 글 기준 글자 위치, 시트 칸은 앞뒤 공백을 빼고 저장하므로 맞춰서)
function collectSheetImagePositions() {
    const out = {};
    document.querySelectorAll('#trouble-sheet .ts-ce').forEach(ce => {
        const st = readSheetFlow(ce);
        if (!st.imgs.length) return;
        const trimmed = !!(ce._src && ce._src.dataset.sheet);
        const lead = trimmed ? st.text.length - st.text.trimStart().length : 0;
        const len = trimmed ? st.text.trim().length : st.text.length;
        out[ce.dataset.imgKey] = st.imgs.map(x => Math.max(0, Math.min(len, x.pos - lead)));
    });
    return out;
}

// 이미지 파일을 입력창에 추가 (붙여넣기·사진 첨부 공통: 형식·용량·개수 제한)
// at: 넣을 커서 위치 { key, pos, before } (없으면 맨 아래)
function addSheetImageFiles(files, ce, at) {
    if (!ce) return;
    const max = getSheetImageMax(ce);
    let pendingCount = ce.querySelectorAll('.ts-img-item').length;
    let pendingBytes = getSheetImagesTotalBytes();
    const ok = [];
    for (const file of files) {
        if (!SHEET_IMG_TYPES.includes(file.type)) {
            alert('PNG 또는 JPG 이미지만 추가할 수 있습니다.');
            continue;
        }
        if (file.size > SHEET_IMG_MAX_BYTES) {
            alert(`이미지 용량은 1장당 최대 1MB까지 가능합니다.\n(현재 ${(file.size / 1024 / 1024).toFixed(1)}MB - 필요한 부분만 작게 캡처해 주세요.)`);
            continue;
        }
        if (pendingCount >= max) {
            alert(`이미지는 이 영역에 최대 ${max}장까지 넣을 수 있습니다.`);
            break;
        }
        if (pendingBytes + file.size > SHEET_IMG_MAX_TOTAL_BYTES) {
            alert('시트 전체 이미지 용량은 최대 10MB까지 가능합니다.\n사용하지 않는 이미지를 삭제해 주세요.');
            break;
        }
        pendingCount += 1;
        pendingBytes += file.size;
        ok.push(file);
    }
    if (!ok.length) return;
    // 다 읽은 뒤 한 번에 커서 위치에 (선택한 순서대로)
    Promise.all(ok.map(file => new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = (evt) => resolve(evt.target.result);
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
    }))).then(srcs => {
        const room = max - ce.querySelectorAll('.ts-img-item').length;
        const valid = srcs.filter(Boolean).slice(0, Math.max(0, room));
        if (valid.length) insertSheetImages(ce, valid, at);
    });
}

function handleSheetImagePaste(e) {
    if (isTroubleSheetLocked()) return; // [추가] 등록된 Trouble은 수정 중일 때만
    const target = e.target && e.target.nodeType === 1 ? e.target : (e.target && e.target.parentElement);
    let ce = target && target.closest ? target.closest('.ts-ce') : null;
    let at = null;
    if (ce) {
        at = getSheetCaretInfo(ce); // [수정] 커서 위치에 이미지 넣기
    } else {
        // 첨부 자료 페이지는 입력창이 아닌 곳을 클릭한 상태에서도 붙여넣기 가능 (맨 아래)
        const page = target && target.closest ? target.closest('.ts-page-attach') : null;
        ce = page ? page.querySelector('.ts-ce[data-img-key="attach"]') : null;
    }
    if (!ce || !ce.closest('#trouble-sheet .ts-img-enabled')) return;
    const cd = e.clipboardData;
    if (!cd) return;

    const files = Array.from(cd.items || []).filter(it => it.kind === 'file').map(it => it.getAsFile()).filter(Boolean);
    const text = cd.getData('text/plain');
    // 엑셀·워드처럼 글자와 이미지가 함께 복사된 경우, 이미지가 없는 경우는 글자로 (서식 없이)
    if (!files.length || (text && text.trim() && target.closest('.ts-ce'))) {
        if (target.closest('.ts-ce')) {
            e.preventDefault();
            if (text) insertSheetPlainText(text.replace(/\r\n?/g, '\n'));
        }
        return;
    }
    e.preventDefault();
    addSheetImageFiles(files, ce, at);
}

function buildConsultRow(row = {}) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><input type="date" class="ts-input ts-center" data-consult="date" value="${escapeHtml(row.date || '')}"></td>
        <td><textarea class="ts-input ts-area ts-center" rows="1" data-consult="target" placeholder="협의 대상 (부서 / 담당자)">${escapeHtml(row.target || '')}</textarea></td>
        <td><textarea class="ts-input ts-area" rows="1" data-consult="content" placeholder="협의 내용 및 진행 사항">${escapeHtml(row.content || '')}</textarea></td>
        <td class="ts-no-print"><button type="button" class="btn-del-sm ts-consult-del" title="행 삭제">✕</button></td>`;
    tr.querySelector('.ts-consult-del').addEventListener('click', () => {
        const hasValue = Array.from(tr.querySelectorAll('[data-consult]')).some(el => el.value.trim());
        if (hasValue && !confirm('이 협의 이력을 삭제하시겠습니까?')) return;
        tr.remove();
    });
    tr.querySelectorAll('textarea').forEach(el => {
        el.addEventListener('input', () => adjustTextareaHeight(el));
    });
    return tr;
}

function renderConsultRows(rows) {
    const tbody = document.getElementById('trouble-consult-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    const list = rows.length ? rows : [{}];  // [수정] 빈 시트는 입력용 빈 행 1개
    list.forEach(r => tbody.appendChild(buildConsultRow(r)));
}

function setupTroubleSheetEvents() {
    const addBtn = document.getElementById('btn-add-trouble-consult');
    if (addBtn) {
        addBtn.addEventListener('click', () => {
            const tbody = document.getElementById('trouble-consult-tbody');
            if (!tbody) return;
            const today = new Date();
            const tr = buildConsultRow({
                date: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
            });
            tbody.appendChild(tr);
            const target = tr.querySelector('[data-consult="target"]');
            if (target) target.focus();
        });
    }
    // 시트의 모든 입력 칸은 내용에 맞춰 높이 자동 조절
    const sheet = document.getElementById('trouble-sheet');
    if (sheet) {
        ensureSheetImageLists();
        setupSheetImageFileButtons(sheet); // [추가] 모바일: 칸별 사진 파일 첨부 버튼
        sheet.addEventListener('paste', handleSheetImagePaste);
        // [추가] 사진 첨부 버튼을 눌러도 마지막 커서 위치에 이미지가 들어가도록 기억
        document.addEventListener('selectionchange', rememberSheetCaret);
        ['keyup', 'click', 'input'].forEach(ev => sheet.addEventListener(ev, rememberSheetCaret));
        setupSheetImageResize(sheet); // [추가] 이미지 크기 조절
        setupSheetImageMove(sheet); // [추가] 이미지 끌어서 옮기기
        sheet.addEventListener('input', (e) => {
            if (e.target && e.target.tagName === 'TEXTAREA') adjustTextareaHeight(e.target);
        });
    }
}

/* --------------------------------------------------------------------------
   [추가] 기타 이슈 사업장·설비명 선택
   - 등록된 장비(ADMIN 장비 정보)를 검색 드롭다운으로 선택 → 모델명·Serial 등 자동 입력
   - [직접입력] 버튼을 누르면 글자로 직접 입력 ([목록선택]으로 다시 돌아감)
   - 위드온 등록 장비 상세 정보에서는 사용하지 않음
   -------------------------------------------------------------------------- */
let etcEquipListCache = null;
let etcPickerReady = false;

function loadEtcEquipList() {
    if (etcEquipListCache) return Promise.resolve(etcEquipListCache);
    return fetch('/api/equipment')
        .then(res => res.json())
        .then(list => {
            etcEquipListCache = Array.isArray(list) ? list.filter(e => (e.name || '').trim() !== '기타(ETC)') : [];
            return etcEquipListCache;
        })
        .catch(err => {
            console.error('장비 목록 불러오기 실패:', err);
            return [];
        });
}

function etcSheetField(key) {
    return document.querySelector(`#trouble-sheet [data-sheet="${key}"]`);
}

function etcEquipLabel(e) {
    const name = e.model_abbr || e.name || '';
    const sub = e.cust_equip_name ? ` [${e.cust_equip_name}]` : (e.serial_no ? ` (${e.serial_no})` : '');
    return name + sub;
}

// [추가] 시트 설비명 칸에 들어갈 값: 고객사 장비명 (없으면 모델 + Serial)
function etcEquipSheetName(e) {
    return (e.cust_equip_name || '').trim() || etcEquipLabel(e);
}

function etcPickCell(kind) {
    return document.querySelector(`#trouble-sheet [data-pick-cell="${kind}"]`);
}

function setEtcPickMode(kind, pick) {
    const cell = etcPickCell(kind);
    if (!cell) return;
    cell.classList.toggle('pick-mode', pick);
    const btn = cell.querySelector('.ts-pick-toggle');
    if (btn) btn.textContent = pick ? '직접입력' : '목록선택';
}

function renderEtcSiteOptions(list) {
    const sel = document.getElementById('ts-pick-site');
    if (!sel) return;
    const sites = Array.from(new Set(list.map(e => (e.site_name || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko'));
    sel.innerHTML = '<option value="">사업장 선택</option>'
        + sites.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
}

function renderEtcEquipOptions(list, site) {
    const sel = document.getElementById('ts-pick-equip');
    if (!sel) return;
    const items = site ? list.filter(e => (e.site_name || '').trim() === site) : list;
    sel.innerHTML = '<option value="">설비 선택</option>' + items.map(e => {
        const label = site ? etcEquipLabel(e) : `${e.site_name || '-'} · ${etcEquipLabel(e)}`;
        const search = [e.site_name, e.model_abbr, e.name, e.cust_equip_name, e.serial_no].filter(Boolean).join(' ');
        // [수정] 목록에는 모델 + 고객사 장비명, 선택 후에는 고객사 장비명만 표시
        return `<option value="${escapeHtml(e.id)}" data-search="${escapeHtml(search)}" data-display="${escapeHtml(etcEquipSheetName(e))}">${escapeHtml(label)}</option>`;
    }).join('');
}

function applyEtcEquip(e) {
    const set = (key, v) => {
        if (key === 'delivery') { setTroubleDeliveryValue(v); return; } // [추가] 납품일: 날짜 칸
        const el = etcSheetField(key);
        if (el) el.value = v || '';
    };
    const lineParts = [e.floor, e.detail_loc].map(v => String(v || '').trim()).filter(Boolean);
    set('equip_ref', e.id);
    set('customer', e.site_name);
    set('site', e.building);
    set('line', lineParts.join(' '));
    set('equip_name', etcEquipSheetName(e)); // [수정] 고객사 장비명만
    set('model', e.model_name || e.name);
    set('delivery', e.delivery_date);
    set('equip_serial', e.serial_no);
}

function initEtcPicker() {
    if (etcPickerReady) return;
    const siteSel = document.getElementById('ts-pick-site');
    const equipSel = document.getElementById('ts-pick-equip');
    if (!siteSel || !equipSel) return;
    etcPickerReady = true;

    const sitePicker = makeSearchableSelect(siteSel, '사업장 검색...');
    const equipPicker = makeSearchableSelect(equipSel, '설비명, 모델, Serial 검색...');
    document.addEventListener('click', () => {
        if (sitePicker) sitePicker.close();
        if (equipPicker) equipPicker.close();
    });

    siteSel.addEventListener('change', () => {
        const list = etcEquipListCache || [];
        const site = siteSel.value;
        const customer = etcSheetField('customer');
        if (customer) customer.value = site;
        // 다른 사업장을 고르면 선택했던 설비는 해제
        const ref = etcSheetField('equip_ref');
        const cur = list.find(e => ref && e.id === ref.value);
        if (cur && (cur.site_name || '').trim() !== site) {
            ref.value = '';
            equipSel.value = '';
        }
        renderEtcEquipOptions(list, site);
        equipSel.value = (ref && ref.value) || '';
        troubleSearchableSelects.forEach(x => x.refresh());
    });

    equipSel.addEventListener('change', () => {
        const list = etcEquipListCache || [];
        const e = list.find(x => x.id === equipSel.value);
        if (!e) {
            const ref = etcSheetField('equip_ref');
            if (ref) ref.value = '';
            return;
        }
        applyEtcEquip(e);
        const site = (e.site_name || '').trim();
        setEtcPickMode('site', true);
        siteSel.value = site;
        renderEtcEquipOptions(list, site);
        equipSel.value = e.id;
        troubleSearchableSelects.forEach(x => x.refresh());
        setTimeout(adjustAllTextareaHeights, 0);
    });

    document.querySelectorAll('#trouble-sheet [data-pick-toggle]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const kind = btn.dataset.pickToggle;
            const cell = etcPickCell(kind);
            const toManual = cell && cell.classList.contains('pick-mode');
            setEtcPickMode(kind, !toManual);
            if (toManual) {
                // 직접입력: 등록 장비 연결 해제, 입력 칸으로 이동
                if (kind === 'equip') {
                    const ref = etcSheetField('equip_ref');
                    if (ref) ref.value = '';
                    equipSel.value = '';
                }
                const input = cell.querySelector('.ts-input');
                if (input) input.focus();
            }
            troubleSearchableSelects.forEach(x => x.refresh());
        });
    });
}

function prepareEtcEquipPicker(source) {
    if (source !== 'etc') return;
    initEtcPicker();
    const siteSel = document.getElementById('ts-pick-site');
    const equipSel = document.getElementById('ts-pick-equip');
    if (!siteSel || !equipSel) return;
    const modal = document.getElementById('trouble-detail-modal');
    const openedId = modal ? modal.dataset.troubleId : '';

    // 목록을 받기 전에는 저장값 그대로 보이도록 일단 직접입력 상태
    setEtcPickMode('site', false);
    setEtcPickMode('equip', false);

    loadEtcEquipList().then(list => {
        // 불러오는 사이 다른 건을 열었으면 무시
        if (!modal || modal.dataset.troubleId !== openedId || modal.dataset.source !== 'etc') return;
        renderEtcSiteOptions(list);
        const customer = (etcSheetField('customer') || {}).value || '';
        const ref = (etcSheetField('equip_ref') || {}).value || '';
        const equipName = (etcSheetField('equip_name') || {}).value || '';
        const sites = Array.from(siteSel.options).map(o => o.value);

        const sitePick = !customer || sites.includes(customer);
        setEtcPickMode('site', sitePick);
        siteSel.value = sitePick ? customer : '';
        renderEtcEquipOptions(list, sitePick ? customer : '');

        const matched = list.find(e => e.id === ref);
        const equipPick = !!matched || !equipName;
        setEtcPickMode('equip', equipPick);
        equipSel.value = matched ? matched.id : '';
        troubleSearchableSelects.forEach(x => x.refresh());
    });
}

/* --------------------------------------------------------------------------
   [추가] 기타 이슈 '장비 작업 불러오기'
   - 운영관리에서 완료 처리된 작업 목록을 검색해서 고르면 시트에 입력
   - 장비 정보(사업장·설비명·모델·Serial 등), 이슈 발생일(작업일), 점검자(작업자),
     이슈 내용(작업 내용), 발생 증상 / 발생 원인 / 조치내용(증상·원인·조치사항)
   -------------------------------------------------------------------------- */
let equipWorkCache = null;
let equipWorkCacheKey = null; // [추가] 불러온 작업일 기간 ('시작|종료')
let equipWorkLoading = null;
let equipWorkLoadingKey = null;

function getEquipWorkDateRange() {
    const v = (id) => ((document.getElementById(id) || {}).value || '').trim();
    let from = v('tw-date-from');
    let to = v('tw-date-to');
    if (from && to && from > to) [from, to] = [to, from];
    return { from, to, key: `${from}|${to}` };
}

// [수정] 작업일 기간이 바뀌면 서버에서 그 기간 작업을 다시 불러옴 (기간 없으면 최근순)
function fetchEquipWorks() {
    const range = getEquipWorkDateRange();
    if (equipWorkCache && equipWorkCacheKey === range.key) return Promise.resolve(equipWorkCache);
    if (equipWorkLoading && equipWorkLoadingKey === range.key) return equipWorkLoading;
    const params = new URLSearchParams();
    if (range.from) params.set('date_from', range.from);
    if (range.to) params.set('date_to', range.to);
    const key = range.key;
    const loading = fetch('/api/trouble/works' + (params.toString() ? `?${params}` : ''))
        .then(res => res.json())
        .then(json => {
            if (json.status !== 'success') throw new Error(json.message || '작업 목록 불러오기 실패');
            const data = (json.data || []).map(w => {
                w._search = [w.site, w.model, w.model_abbr, w.cust_equip_name, w.serial, w.type, w.detail,
                    w.content, w.memo, w.symptom, w.cause, w.action, w.worker, w.date].join(' ').toLowerCase();
                w._group = reportSiteGroupOf(w.site || '');
                return w;
            });
            // 그사이 기간을 다시 바꿨으면 지금 화면의 기간 결과만 남김
            if (getEquipWorkDateRange().key === key) {
                equipWorkCache = data;
                equipWorkCacheKey = key;
            }
            return data;
        })
        .finally(() => {
            if (equipWorkLoadingKey === key) { equipWorkLoading = null; equipWorkLoadingKey = null; }
        });
    equipWorkLoading = loading;
    equipWorkLoadingKey = key;
    return loading;
}

function equipWorkLabel(w) {
    const name = w.model_abbr || w.model || '';
    const sub = w.cust_equip_name ? ` [${w.cust_equip_name}]` : (w.serial ? ` (${w.serial})` : '');
    return (name + sub) || '-';
}

// [추가] 작업 불러오기 필터 (작업 구분 → 사업장 → 모델 → 장비 순으로 좁혀짐)
function equipWorkModel(w) {
    return w.model_abbr || w.model || '';
}

function getEquipWorkFilter() {
    const v = (id) => ((document.getElementById(id) || {}).value || '');
    return { site: v('tw-filter-site'), model: v('tw-filter-model'), equip: v('tw-filter-equip'), type: v('tw-filter-type') };
}

function fillEquipWorkSelect(id, allLabel, items, keep) {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = `<option value="">${allLabel}</option>`
        + items.map(([v, label]) => `<option value="${escapeHtml(v)}">${escapeHtml(label)}</option>`).join('');
    sel.value = items.some(([v]) => v === keep) ? keep : '';
}

// [수정] 사업장 필터는 사업장 구분 기준 (Trouble 이력 관리 필터와 같음)
function equipWorkSiteMatch(w, site) {
    return !site || w._group === site || w.site === site;
}

// [수정] 작업 구분 → 사업장 → 모델 → 장비 순으로 좁혀짐 (앞에서 고른 값에 맞는 항목만 다음 목록에 표시)
// level: 바뀐 필터 ('type' 이면 사업장부터, 'site' 이면 모델부터, 'model' 이면 장비만 다시 / 선택값은 목록에 있으면 유지)
// autoSite: 창을 열 때 계정 사업장 구분을 기본 선택 (해당 작업이 없어도 선택해 둠)
// autoType: 창을 열 때 작업 구분 기본 선택 (비정기)
function renderEquipWorkFilters(level, autoSite, autoType) {
    const all = equipWorkCache || [];
    const keep = getEquipWorkFilter();
    if (autoSite !== undefined) keep.site = autoSite;
    if (autoType !== undefined) keep.type = autoType;
    const uniq = (arr) => Array.from(new Set(arr.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko'));
    const cur = () => getEquipWorkFilter();

    if (level === 'type') {
        const types = uniq(all.map(w => w.type).concat(keep.type ? [keep.type] : []));
        fillEquipWorkSelect('tw-filter-type', '전체 작업 구분', types.map(s => [s, s]), keep.type);
        const type = cur().type;
        const byType = all.filter(w => !type || w.type === type);
        const groups = uniq(byType.map(w => w._group).concat(keep.site ? [keep.site] : []));
        fillEquipWorkSelect('tw-filter-site', '전체 사업장', groups.map(s => [s, s]), keep.site);
    }
    if (level === 'type' || level === 'site') {
        const f = cur();
        const bySite = all.filter(w => (!f.type || w.type === f.type) && equipWorkSiteMatch(w, f.site));
        fillEquipWorkSelect('tw-filter-model', '전체 모델', uniq(bySite.map(equipWorkModel)).map(s => [s, s]), keep.model);
    }
    // 장비 목록 (사업장은 표시하지 않음)
    const f = cur();
    const equips = new Map();
    all.filter(w => w.equip_id && (!f.type || w.type === f.type) && equipWorkSiteMatch(w, f.site)
        && (!f.model || equipWorkModel(w) === f.model))
        .forEach(w => {
            if (!equips.has(w.equip_id)) equips.set(w.equip_id, equipWorkLabel(w));
        });
    const items = Array.from(equips.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ko'));
    fillEquipWorkSelect('tw-filter-equip', '전체 장비', items, keep.equip);
}

function renderEquipWorkList() {
    const listEl = document.getElementById('tw-list');
    const countEl = document.getElementById('tw-count');
    const searchEl = document.getElementById('tw-search');
    if (!listEl) return;
    const all = equipWorkCache || [];
    const words = String((searchEl && searchEl.value) || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const f = getEquipWorkFilter();
    const filtered = all.filter(w => equipWorkSiteMatch(w, f.site)
        && (!f.model || equipWorkModel(w) === f.model)
        && (!f.equip || w.equip_id === f.equip)
        && (!f.type || w.type === f.type)
        && (!words.length || words.every(k => w._search.includes(k))));
    const shown = filtered.slice(0, 200);
    if (countEl) {
        countEl.textContent = filtered.length > shown.length
            ? `${filtered.length}건 중 최근 ${shown.length}건 표시 (검색어·작업일로 좁혀 주세요)`
            : `${filtered.length}건`;
    }
    if (!shown.length) {
        listEl.innerHTML = '<div class="tw-empty">조건에 맞는 완료 작업이 없습니다.</div>';
        return;
    }
    listEl.innerHTML = shown.map((w, idx) => {
        const kind = [w.type, w.detail].filter(Boolean).join(' · ') || '-';
        const text = [w.content, w.symptom].map(v => String(v || '').trim()).filter(Boolean).join(' / ') || String(w.memo || '').split('\n')[0] || '-';
        return `<div class="tw-item" data-idx="${all.indexOf(w)}">
            <div class="tw-line1">
                <span class="tw-date">${escapeHtml(w.date || '-')}</span>
                <span class="tw-site">${escapeHtml(w.site || '-')}</span>
                <span class="tw-equip">${escapeHtml(equipWorkLabel(w))}</span>
                <span class="tw-worker">${escapeHtml(w.worker || '')}</span>
            </div>
            <div class="tw-line2"><span class="tw-kind">${escapeHtml(kind)}</span> <span class="tw-text">${escapeHtml(text)}</span></div>
        </div>`;
    }).join('');
}

function openEquipWorkPicker() {
    const picker = document.getElementById('trouble-work-picker');
    const listEl = document.getElementById('tw-list');
    const searchEl = document.getElementById('tw-search');
    if (!picker) return;
    picker.style.display = 'flex';
    if (searchEl) searchEl.value = '';
    ['tw-filter-site', 'tw-filter-model', 'tw-filter-equip', 'tw-filter-type', 'tw-date-from', 'tw-date-to'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    // [추가] 처음 열면 계정 사업장 구분 · 작업 구분 '비정기'로 자동 필터
    reloadEquipWorks(getReportAccountSiteGroup(), true, '비정기');
}

// [추가] 작업 목록 불러오기 (작업일 기간이 바뀌었으면 서버에서 다시)
function reloadEquipWorks(autoSite, focusSearch, autoType) {
    const listEl = document.getElementById('tw-list');
    const searchEl = document.getElementById('tw-search');
    const key = getEquipWorkDateRange().key;
    if (!(equipWorkCache && equipWorkCacheKey === key) && listEl) {
        listEl.innerHTML = '<div class="tw-empty">작업 목록을 불러오는 중입니다...</div>';
    }
    fetchEquipWorks()
        .then(() => {
            if (getEquipWorkDateRange().key !== key) return; // 그사이 기간이 바뀜
            renderEquipWorkFilters('type', autoSite, autoType);
            renderEquipWorkList();
            if (focusSearch && searchEl) searchEl.focus();
        })
        .catch(err => {
            console.error(err);
            if (getEquipWorkDateRange().key === key && listEl) listEl.innerHTML = '<div class="tw-empty">작업 목록을 불러오지 못했습니다.</div>';
        });
}

function closeEquipWorkPicker() {
    const picker = document.getElementById('trouble-work-picker');
    if (picker) picker.style.display = 'none';
    troubleSearchableSelects.forEach(x => x.close());
}

function applyEquipWork(w) {
    setTroubleDirty(true); // [추가] 작업 불러오기로 채운 내용도 저장 전이면 확인
    const byId = (id) => document.getElementById(id);
    const fields = {
        situation: byId('trouble-modal-situation'),
        symptom: byId('trouble-modal-symptom'),
        cause: byId('trouble-modal-cause'),
        action: byId('trouble-modal-action-taken'),
        inspection: etcSheetField('inspection')
    };
    const hasText = Object.values(fields).some(el => el && el.value.trim());
    if (hasText && !confirm('이미 입력된 ISSUE 증상·설비 상태·현장 점검 결과·조치내용을 불러온 작업 내용으로 바꿉니다.\n계속하시겠습니까?')) return false;

    // 1) 장비 정보: 등록 장비면 목록 선택 상태로 자동 입력
    const eq = (etcEquipListCache || []).find(e => e.id === w.equip_id);
    if (eq) {
        applyEtcEquip(eq);
        const siteSel = document.getElementById('ts-pick-site');
        const equipSel = document.getElementById('ts-pick-equip');
        setEtcPickMode('site', true);
        setEtcPickMode('equip', true);
        if (siteSel) siteSel.value = (eq.site_name || '').trim();
        renderEtcEquipOptions(etcEquipListCache || [], (eq.site_name || '').trim());
        if (equipSel) equipSel.value = eq.id;
    } else {
        const set = (key, v) => { const el = etcSheetField(key); if (el && v) el.value = v; };
        set('customer', w.site);
        set('equip_name', w.cust_equip_name || equipWorkLabel(w));
        set('model', w.model);
        set('equip_serial', w.serial);
    }

    // 2) 날짜 · 점검자
    const occur = byId('trouble-modal-occur-date');
    if (occur && w.date) occur.value = String(w.date).substring(0, 10);
    const inspector = etcSheetField('inspector');
    if (inspector && w.worker) inspector.value = w.worker;

    // 3) 내용: 세부 구분 → 이슈 내용, 증상·원인·조치사항 → 각 칸 (따로 없으면 메모를 점검내역에)
    // [수정] 이슈 내용: 비정기는 세부 구분 1·2, 그 외 작업 구분은 세부 구분 (없으면 작업 내용)
    const clean = (v) => { const x = String(v || '').trim(); return x && x !== '-' ? x : ''; };
    const isIrregular = String(w.type || '').trim() === '비정기';
    const details = (isIrregular ? [w.detail_type, w.detail_type2] : [w.detail_type, w.detail_type2, w.detail_type3]).map(clean).filter(Boolean);
    const situation = details.join(' / ') || clean(w.detail) || clean(w.content);
    if (fields.situation) fields.situation.value = situation;
    if (fields.symptom) fields.symptom.value = w.symptom || '';
    if (fields.cause) fields.cause.value = w.cause || '';
    if (fields.action) fields.action.value = w.action || '';
    if (fields.inspection && !(w.symptom || w.cause || w.action) && w.memo) fields.inspection.value = w.memo;

    troubleSearchableSelects.forEach(x => x.refresh());
    setTimeout(adjustAllTextareaHeights, 0);
    return true;
}

function setupEquipWorkLoader() {
    const btn = document.getElementById('btn-load-equip-work');
    const picker = document.getElementById('trouble-work-picker');
    if (!btn || !picker || btn.dataset.bound) return;
    btn.dataset.bound = '1';

    btn.addEventListener('click', () => {
        // 장비 목록도 함께 준비 (등록 장비면 목록 선택 상태로 입력)
        loadEtcEquipList().then(list => { if (list.length) renderEtcSiteOptions(list); });
        openEquipWorkPicker();
    });
    document.getElementById('btn-close-work-picker').addEventListener('click', closeEquipWorkPicker);
    picker.addEventListener('click', (e) => { if (e.target === picker) closeEquipWorkPicker(); });

    // [추가] 장비 선택: 검색 드롭다운 (목록 너비를 선택 칸에 고정, 긴 장비명은 …)
    const equipPicker = makeSearchableSelect(document.getElementById('tw-filter-equip'), '장비명, Serial 검색...');
    if (equipPicker) picker.addEventListener('click', () => equipPicker.close());

    [['tw-filter-type', 'type'], ['tw-filter-site', 'site'], ['tw-filter-model', 'model'], ['tw-filter-equip', '']].forEach(([id, level]) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        sel.addEventListener('change', () => {
            if (level) renderEquipWorkFilters(level); // 작업 구분·사업장·모델이 바뀌면 다음 단계 목록 다시
            renderEquipWorkList();
        });
    });

    // [추가] 작업일 기간 필터
    ['tw-date-from', 'tw-date-to'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => reloadEquipWorks());
    });
    const dateClear = document.getElementById('tw-date-clear');
    if (dateClear) {
        dateClear.addEventListener('click', () => {
            ['tw-date-from', 'tw-date-to'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
            reloadEquipWorks();
        });
    }

    const searchEl = document.getElementById('tw-search');
    let timer = null;
    searchEl.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(renderEquipWorkList, 150);
    });
    searchEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); closeEquipWorkPicker(); }
    });

    document.getElementById('tw-list').addEventListener('click', (e) => {
        const item = e.target.closest('.tw-item');
        if (!item) return;
        const w = (equipWorkCache || [])[Number(item.dataset.idx)];
        if (!w) return;
        loadEtcEquipList().then(() => {
            if (applyEquipWork(w)) {
                const ref = etcSheetField('work_ref');
                if (ref) ref.value = String(w.id);
                closeEquipWorkPicker();
            }
        });
    });
}

/* --------------------------------------------------------------------------
   [추가] Trouble 이력 관리 건수 요약 (Tracking 메뉴 방식)
   - 전체 / 조치완료 / 조치중, 누르면 그 상태만 보기 (다시 누르면 해제)
   -------------------------------------------------------------------------- */
function troubleEtcStatus(t) {
    if (t.status === '작성중') return '작성중'; // [추가] 등록 전
    return (t.status === '조치완료' || t.status === '기록완료') ? '조치완료' : '조치중';
}

// [추가] 건수 카드 조건: 조치완료 / 조치중 / 공유
function troubleSummaryMatch(t, key) {
    return key === 'shared' ? !!t.is_shared : troubleEtcStatus(t) === key;
}

function renderTroubleSummary(rows) {
    const el = document.getElementById('trouble-summary');
    if (!el) return;
    const cards = [
        { key: '', label: '전체 건수', color: '#c9d1d9' },
        { key: '조치완료', label: '조치완료', color: 'var(--c-green, #3fb950)' },
        { key: '조치중', label: '조치중', color: 'var(--c-orange, #f0883e)' },
        { key: 'shared', label: '공유', color: 'var(--c-blue, #58a6ff)' } // [추가] Home 이슈 공유 중
    ];
    el.innerHTML = cards.map(c => {
        const count = c.key ? rows.filter(t => troubleSummaryMatch(t, c.key)).length : rows.length;
        const active = troubleStatusFilter === c.key ? ' active' : '';
        return `<button type="button" class="trouble-summary-card${active}" data-key="${c.key}" style="--lv-color: ${c.color};">
            <span class="trouble-summary-label">${c.label}</span><span class="trouble-summary-count">${count}</span>
        </button>`;
    }).join('');
    el.querySelectorAll('.trouble-summary-card').forEach(btn => {
        btn.addEventListener('click', () => {
            troubleStatusFilter = (troubleStatusFilter === btn.dataset.key) ? '' : btn.dataset.key;
            applyTroubleFilter();
        });
    });
}

/* --------------------------------------------------------------------------
   [추가] Trouble 이력 관리 사업장 · 모델 · 장비 필터
   - 등록된 장비(ADMIN 장비 정보)의 사업장 / 모델 / 장비만 목록에 표시
   - 직접 입력한 사업장·모델·설비는 따로 표시하지 않고 [직접입력] 항목으로 모아 보기
   - 사업장 → 모델 → 장비 순으로 좁혀지고, 드롭다운 안에서 검색 가능
   -------------------------------------------------------------------------- */
const REPORT_MANUAL = '__manual__';
let reportSiteAutoDone = false; // [추가] 계정 사업장 자동 필터는 화면을 열 때 한 번만

// [추가] 사업장 → 사업장 구분 (ADMIN 사업장 정보의 구분, 없으면 기타사업장)
function reportSiteGroupOf(siteName) {
    if (typeof window.getSiteGroupName === 'function') return window.getSiteGroupName(siteName);
    try {
        const meta = JSON.parse(localStorage.getItem(`site_meta_${siteName}`));
        if (meta && meta.group) return meta.group;
    } catch (e) { }
    return '기타사업장';
}

// [추가] 로그인 계정의 사업장 구분 (소속 부서 기준 → 계정 사업장)
function getReportAccountSiteGroup() {
    const deptSite = typeof window.getSiteByDepartment === 'function' ? window.getSiteByDepartment(sessionStorage.getItem('userDepartment')) : '';
    if (deptSite) return deptSite;
    const raw = (sessionStorage.getItem('user_site') || sessionStorage.getItem('userSite') || (window.currentUser && window.currentUser.site) || '').trim();
    if (!raw || ['전체', '구분없음', 'None', 'null'].includes(raw)) return '';
    // 계정에 사업장 구분이 바로 들어 있으면 그대로, 사업장명이면 구분으로 바꿈
    try {
        if (localStorage.getItem(`site_meta_${raw}`)) return reportSiteGroupOf(raw);
    } catch (e) { }
    return raw;
}

function reportSiteOf(sh) {
    return String(sh.customer || '').trim();
}

function reportModelOf(sh) {
    return String(sh.model || '').trim();
}

function reportRegistry() {
    const list = etcEquipListCache || [];
    const sites = new Set(list.map(e => String(e.site_name || '').trim()).filter(Boolean));
    const models = new Map(); // 모델명·약어 → 표시용 모델명
    list.forEach(e => {
        const name = String(e.name || e.model_name || '').trim();
        if (!name) return;
        models.set(name, name);
        const abbr = String(e.model_abbr || '').trim();
        if (abbr) models.set(abbr, name);
    });
    const ids = new Set(list.map(e => e.id));
    return { sites, models, ids, ready: list.length > 0 };
}

// 칸 값의 분류: '' (비어 있음) / REPORT_MANUAL (직접입력) / 등록된 값
function reportValueOf(kind, sh, reg) {
    if (kind === 'site') {
        // [수정] 사업장 필터는 사업장 구분(SEC, SKH 이천 등)으로
        const v = reportSiteOf(sh);
        if (!v) return '';
        return (!reg.ready || reg.sites.has(v)) ? reportSiteGroupOf(v) : REPORT_MANUAL;
    }
    if (kind === 'model') {
        const v = reportModelOf(sh);
        if (!v) return '';
        if (!reg.ready) return v;
        return reg.models.has(v) ? reg.models.get(v) : REPORT_MANUAL;
    }
    // 장비: 목록에서 고른 등록 장비만 장비별로, 나머지(직접 입력한 설비명)는 직접입력
    const ref = String(sh.equip_ref || '').trim();
    if (ref && (!reg.ready || reg.ids.has(ref))) return 'ref:' + ref;
    return String(sh.equip_name || '').trim() ? REPORT_MANUAL : '';
}

function reportFilterMatch(kind, sh, value) {
    if (!value) return true;
    return reportValueOf(kind, sh, reportRegistry()) === value;
}

function getReportFilter() {
    const v = (id) => ((document.getElementById(id) || {}).value || '');
    return { site: v('trouble-rpt-site'), model: v('trouble-rpt-model'), equip: v('trouble-rpt-equip') };
}

function fillReportSelect(id, allLabel, items, keep, hasManual) {
    const sel = document.getElementById(id);
    if (!sel) return;
    const all = hasManual ? items.concat([{ value: REPORT_MANUAL, label: '직접입력', search: '직접입력 수기' }]) : items;
    sel.innerHTML = `<option value="">${allLabel}</option>` + all.map(it =>
        `<option value="${escapeHtml(it.value)}"${it.search ? ` data-search="${escapeHtml(it.search)}"` : ''}>${escapeHtml(it.label)}</option>`).join('');
    sel.value = all.some(it => it.value === keep) ? keep : '';
}

// level: 'site' = 전체 다시, 'model' = 모델·장비 다시, 'equip' = 장비만 다시
function renderReportFilters(level) {
    const keep = getReportFilter();
    const reg = reportRegistry();
    const sheets = allEtcIssues.map(t => parseSheetData(t.sheet_data));
    const sortKo = (a, b) => a.localeCompare(b, 'ko');
    const collect = (kind, rows) => {
        const vals = rows.map(sh => reportValueOf(kind, sh, reg));
        return {
            values: Array.from(new Set(vals.filter(v => v && v !== REPORT_MANUAL))).sort(sortKo),
            hasManual: vals.includes(REPORT_MANUAL)
        };
    };

    if (level === 'site') {
        const c = collect('site', sheets);
        // [추가] 처음 한 번: 계정 소속 사업장 구분으로 자동 필터 (해당 Trouble이 없어도 선택해 둠)
        const autoGroup = (!reportSiteAutoDone && reg.ready) ? getReportAccountSiteGroup() : '';
        if (autoGroup && !c.values.includes(autoGroup)) c.values.push(autoGroup);
        c.values.sort(sortKo);
        if (!reportSiteAutoDone && reg.ready) {
            reportSiteAutoDone = true;
            if (autoGroup) keep.site = autoGroup;
        }
        fillReportSelect('trouble-rpt-site', '전체 사업장', c.values.map(v => ({ value: v, label: v })), keep.site, c.hasManual);
    }
    const f1 = getReportFilter();
    const bySite = sheets.filter(sh => !f1.site || reportValueOf('site', sh, reg) === f1.site);
    if (level === 'site' || level === 'model') {
        const c = collect('model', bySite);
        // [수정] 모델은 [직접입력] 항목 없이 등록된 모델만
        fillReportSelect('trouble-rpt-model', '전체 모델', c.values.map(v => ({ value: v, label: v })), keep.model, false);
    }
    const f2 = getReportFilter();
    const byModel = bySite.filter(sh => !f2.model || reportValueOf('model', sh, reg) === f2.model);
    const equips = new Map();
    let equipManual = false;
    byModel.forEach(sh => {
        const key = reportValueOf('equip', sh, reg);
        if (key === REPORT_MANUAL) { equipManual = true; return; }
        if (!key || equips.has(key)) return;
        const eq = (etcEquipListCache || []).find(e => 'ref:' + e.id === key);
        const name = (eq && (eq.cust_equip_name || etcEquipLabel(eq))) || String(sh.equip_name || '').trim() || '-';
        const site = (eq && eq.site_name) || reportSiteOf(sh);
        equips.set(key, {
            value: key,
            label: `${site || '-'} · ${name}`, // [수정] 사업장 구분 안에 여러 사업장이 있으므로 사업장명 표시
            search: [site, reportModelOf(sh), eq && eq.model_abbr, name, sh.equip_serial, sh.detector_serial].filter(Boolean).join(' ')
        });
    });
    const items = Array.from(equips.values()).sort((a, b) => sortKo(a.label, b.label));
    fillReportSelect('trouble-rpt-equip', '전체 장비', items, keep.equip, equipManual);
    troubleSearchableSelects.forEach(x => x.refresh());
}

function initReportFilters() {
    const ids = [['trouble-rpt-site', '사업장 검색...', 'model'], ['trouble-rpt-model', '모델 검색...', 'equip'],
        ['trouble-rpt-equip', '설비명, 모델, Serial 검색...', '']];
    ids.forEach(([id, ph, nextLevel]) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        makeSearchableSelect(sel, ph);
        sel.addEventListener('change', () => {
            if (nextLevel) renderReportFilters(nextLevel); // 사업장·모델이 바뀌면 아래 단계 목록 다시
            applyTroubleFilter();
        });
    });
    // 등록 장비 목록을 받아 '등록된 값 / 직접입력'을 구분한 뒤 다시 그림
    loadEtcEquipList().then(() => {
        renderReportFilters('site');
        if (allEtcIssues.length) applyTroubleFilter();
    });
}

/* --------------------------------------------------------------------------
   [추가] Trouble 시트 삭제 (최종 관리자 전용)
   - 목록에 있는 Trouble(상세 정보)에서만 버튼 표시, 서버에서도 최종 관리자인지 다시 확인
   -------------------------------------------------------------------------- */
function isTroubleSuperAdmin() {
    const role = sessionStorage.getItem('userRole') || (window.currentUser && window.currentUser.role);
    return role === 'superadmin';
}

function updateTroubleDeleteButton() {
    const btn = document.getElementById('btn-delete-trouble');
    const modal = document.getElementById('trouble-detail-modal');
    if (!btn || !modal) return;
    const show = isTroubleSuperAdmin() && modal.dataset.mode === 'edit' && modal.dataset.source === 'etc' && !!modal.dataset.troubleId;
    btn.style.display = show ? '' : 'none';
}

function setupTroubleDeleteEvent() {
    const btn = document.getElementById('btn-delete-trouble');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
        const modal = document.getElementById('trouble-detail-modal');
        const id = modal ? modal.dataset.troubleId : '';
        if (!id || !isTroubleSuperAdmin()) return;
        const t = findTroubleItem(id, 'etc');
        const sh = parseSheetData(t && t.sheet_data);
        const name = [sh.customer, sh.equip_name].filter(Boolean).join(' / ');
        const issue = String((t && t.situation) || '').split('\n')[0].trim();
        let msg = '이 Trouble 시트를 삭제합니다.\n';
        if (name) msg += `\n${name}`;
        if (issue) msg += `\n${issue}`;
        if (t && t.is_shared) msg += '\n\n※ Home 이슈 공유 중인 Trouble입니다. 공유도 함께 사라집니다.';
        msg += '\n\n삭제하면 되돌릴 수 없습니다. 계속하시겠습니까?';
        if (!confirm(msg)) return;
        btn.disabled = true;
        fetch('/api/trouble/etc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
            body: JSON.stringify({ action: 'DELETE', payload: { id: id } })
        })
            .then(res => res.json())
            .then(data => {
                if (data.status !== 'success') {
                    alert('삭제 실패: ' + (data.message || ''));
                    return;
                }
                alert('삭제되었습니다.');
                closeTroubleModal();
                if (isTroubleListPage()) fetchEtcIssues();
                if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares(); // Home 공유 카드 갱신
            })
            .catch(err => {
                console.error(err);
                alert('삭제 중 오류가 발생했습니다.');
            })
            .finally(() => { btn.disabled = false; });
    });
}

/* --------------------------------------------------------------------------
   [추가] Trouble 등록
   - 작성 중: [저장](임시 저장) + [등록]
   - 등록 후: [등록] 숨김, [저장] → [수정] (관리자 이상만 누를 수 있음, 서버에서도 확인)
   -------------------------------------------------------------------------- */
function isTroubleAdmin() {
    const role = sessionStorage.getItem('userRole') || (window.currentUser && window.currentUser.role);
    return role === 'admin' || role === 'superadmin';
}

// [추가] [수정]·[완료]: 등록 장비면 해당 사업장 관리자만, 직접입력이면 관리자 이상 (서버에서도 확인)
// - 가능하면 '', 아니면 안내 문구
function troubleManageDeniedReason(t, what) {
    if (typeof window.getSiteManageDeniedReason === 'function') {
        return window.getSiteManageDeniedReason((t && t.site_group) || '', what);
    }
    return isTroubleAdmin() ? '' : `${what}은(는) 관리자 이상만 할 수 있습니다.`;
}

function getCurrentTroubleItem() {
    const modal = document.getElementById('trouble-detail-modal');
    if (!modal || modal.dataset.mode !== 'edit' || !modal.dataset.troubleId) return null;
    return findTroubleItem(modal.dataset.troubleId, modal.dataset.source || 'etc');
}

function isCurrentTroubleRegistered() {
    const t = getCurrentTroubleItem();
    return !!(t && t.registered_at);
}

function updateTroubleRegisterButtons() {
    const modal = document.getElementById('trouble-detail-modal');
    const btnSave = document.getElementById('btn-save-trouble');
    const btnReg = document.getElementById('btn-register-trouble');
    if (!modal || !btnSave) return;
    const isEtc = modal.dataset.source === 'etc';
    const t = getCurrentTroubleItem();
    const registered = !!(t && t.registered_at);
    // [추가] 처음 새로 작성하는 화면(아직 저장 전)에서는 PDF·이미지 버튼 숨김
    const isNew = !(modal.dataset.mode === 'edit' && modal.dataset.troubleId);
    ['btn-trouble-pdf', 'btn-trouble-copy-image'].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.style.display = isNew ? 'none' : '';
    });
    if (btnReg) btnReg.style.display = (isEtc && !registered) ? '' : 'none';
    // [추가] 완료 버튼: 등록 후 표시, 관리자 이상만 누를 수 있음
    //  - 조치중: [완료] / 조치완료: [완료 취소] (누르면 조치중으로 되돌림)
    const btnDone = document.getElementById('btn-complete-trouble');
    const done = !!(t && (t.status === '조치완료' || t.status === '기록완료'));
    if (btnDone) {
        btnDone.style.display = (isEtc && registered) ? '' : 'none';
        btnDone.textContent = done ? '완료 취소' : '완료';
        btnDone.dataset.undo = done ? '1' : '';
        btnDone.classList.toggle('ts-btn-undo', done);
        const doneDenied = troubleManageDeniedReason(t, '조치 완료·완료 취소');
        btnDone.disabled = !!doneDenied;
        btnDone.classList.toggle('ts-btn-locked', !!doneDenied);
        btnDone.title = doneDenied || (done ? '완료 취소 (조치중으로 되돌림)' : '조치 완료 처리');
    }
    // [추가] 상태 표시 (작성중 / 조치중 / 조치완료)
    const badge = document.getElementById('trouble-modal-state');
    if (badge) {
        const state = !registered ? '작성중' : (done ? '조치완료' : '조치중');
        badge.textContent = state;
        badge.dataset.state = state;
    }
    // [추가] 등록된 Trouble은 공유 시트 수정 불가 (수정 중일 때만 풀림)
    const editing = !done && !!(troubleEditSession && t && String(troubleEditSession.id) === String(t.id));
    setTroubleSheetLocked(isEtc && registered && !editing);
    modal.classList.toggle('ts-editing', registered && editing); // [추가] 모바일: 수정 중에는 PDF·이미지 버튼 숨김 (CSS)
    // [추가] 수정 중(30분)에는 [완료] 숨김 → [수정완료] 후 다시 표시
    if (btnDone && editing) btnDone.style.display = 'none';
    // [수정] 3단계(조치완료): [완료 취소]만 표시 (수정 버튼 숨김)
    btnSave.style.display = (isEtc && registered && done) ? 'none' : '';
    // [수정] 수정 중: [저장] + [수정완료 (남은 시간)]
    const btnEditDone = document.getElementById('btn-edit-done-trouble');
    if (btnEditDone) {
        btnEditDone.style.display = (registered && editing) ? '' : 'none';
        btnEditDone.disabled = false;
        if (registered && editing) btnEditDone.textContent = `수정완료 (${formatTroubleEditRemain()})`;
        btnEditDone.title = '수정한 내용을 저장하고 수정을 마칩니다. (30분이 지나면 자동 저장 후 종료)';
    }
    if (registered && editing) {
        btnSave.textContent = '저장';
        btnSave.disabled = false;
        btnSave.classList.remove('ts-btn-locked');
        btnSave.title = '저장 (수정은 계속, 끝내려면 [수정완료])';
    } else if (registered) {
        const editDenied = troubleManageDeniedReason(t, '[수정]');
        btnSave.textContent = '수정';
        btnSave.disabled = !!editDenied;
        btnSave.classList.toggle('ts-btn-locked', !!editDenied);
        btnSave.title = `등록: ${t.registered_at}${t.registered_by ? ` (${t.registered_by})` : ''}`
            + (editDenied ? `\n${editDenied}` : '');
    } else {
        btnSave.textContent = '저장';
        btnSave.disabled = false;
        btnSave.classList.remove('ts-btn-locked');
        btnSave.title = isEtc ? '임시 저장 (등록 전까지 누구나 수정 가능)' : '';
    }
}

function setupTroubleRegisterEvent() {
    const btn = document.getElementById('btn-register-trouble');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
        if (!checkTroubleImagesReady()) return;
        if (isCurrentTroubleRegistered()) return;
        if (!checkTroubleRequired()) return; // [추가] 필수 항목
        const name = sessionStorage.getItem('userName') || sessionStorage.getItem('userId') || '로그인 사용자';
        if (!confirm(`작성한 내용으로 Trouble을 등록합니다.\n등록한 사람(${name})과 시각이 기록되고, 등록 후에는 관리자 이상만 수정할 수 있습니다.\n\n등록하시겠습니까?`)) return;
        btn.disabled = true;
        saveTroubleDetail({ keepOpen: true, register: true })
            .then(ok => {
                if (!ok) return;
                updateTroubleRegisterButtons();
                if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares();
                alert('등록되었습니다.');
            })
            .finally(() => { btn.disabled = false; });
    });
}

/* --------------------------------------------------------------------------
   [추가] 조치 완료 (등록된 Trouble, 관리자 이상)
   -------------------------------------------------------------------------- */
function setupTroubleCompleteEvent() {
    const btn = document.getElementById('btn-complete-trouble');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
        const modal = document.getElementById('trouble-detail-modal');
        const id = modal ? modal.dataset.troubleId : '';
        if (!id || !isCurrentTroubleRegistered()) return;
        const denied = troubleManageDeniedReason(getCurrentTroubleItem(), '조치 완료·완료 취소');
        if (denied) {
            alert(denied);
            return;
        }
        const undo = btn.dataset.undo === '1'; // [추가] 완료 취소
        // [수정] 완료: 최종 결과 입력 창을 열고, 입력 창의 [완료]에서 처리
        if (!undo) {
            openTroubleFinalModal(id);
            return;
        }
        if (!confirm('조치 완료를 취소하고 조치중으로 되돌리시겠습니까?\n(5. ISSUE 조치 결과에 입력한 내용은 그대로 남습니다.)')) return;
        submitTroubleComplete(id, true);
    });

    document.getElementById('btn-close-trouble-final').addEventListener('click', closeTroubleFinalModal);
    document.getElementById('btn-cancel-trouble-final').addEventListener('click', closeTroubleFinalModal);
    document.getElementById('btn-submit-trouble-final').addEventListener('click', () => {
        const id = document.getElementById('trouble-final-modal').dataset.troubleId;
        const causeEl = document.getElementById('tf-cause');
        const resultEl = document.getElementById('tf-result');
        const cause = causeEl.value.trim();
        const result = resultEl.value.trim();
        if (!cause) { alert('최종 원인을 입력해 주세요.'); causeEl.focus(); return; }
        if (!result) { alert('조치사항 및 결과를 입력해 주세요.'); resultEl.focus(); return; }
        submitTroubleComplete(id, false, { final_cause: cause, final_result: result });
    });
}

// [추가] 최종 결과 입력 창 (5. 최종 결과에 이미 내용이 있으면 불러옴)
function openTroubleFinalModal(id) {
    const win = document.getElementById('trouble-final-modal');
    const val = (key) => (document.querySelector(`#trouble-sheet [data-sheet="${key}"]`) || {}).value || '';
    win.dataset.troubleId = id;
    document.getElementById('tf-cause').value = val('final_cause');
    document.getElementById('tf-result').value = val('final_result');
    win.style.display = 'flex';
    document.getElementById('tf-cause').focus();
}

function closeTroubleFinalModal() {
    const win = document.getElementById('trouble-final-modal');
    if (win) win.style.display = 'none';
}

// [추가] 완료 / 완료 취소 처리 (완료면 최종 결과를 함께 저장하고 5번 칸에 표시)
function submitTroubleComplete(id, undo, finals) {
    const btn = document.getElementById('btn-complete-trouble');
    const btnSubmit = document.getElementById('btn-submit-trouble-final');
    btn.disabled = true;
    btnSubmit.disabled = true;
    fetch('/api/trouble/etc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
        body: JSON.stringify({ action: undo ? 'UNCOMPLETE' : 'COMPLETE', payload: Object.assign({ id: id }, finals || {}) })
    })
        .then(res => res.json())
        .then(data => {
            if (data.status !== 'success') {
                alert((undo ? '완료 취소 실패: ' : '완료 처리 실패: ') + (data.message || ''));
                return;
            }
            if (!undo && troubleEditSession && String(troubleEditSession.id) === String(id)) {
                stopTroubleEditSession(); // [추가] 완료하면 수정 시간 종료 (서버에서도 종료)
            }
            return fetchEtcIssues().then(() => {
                const t = findTroubleItem(id, 'etc');
                const modal = document.getElementById('trouble-detail-modal');
                if (modal && String(modal.dataset.troubleId) === String(id)) {
                    if (t) setTroubleUpdatedInfo(t.updated_at, t.updated_by);
                    Object.keys(finals || {}).forEach(key => {
                        const el = document.querySelector(`#trouble-sheet [data-sheet="${key}"]`);
                        if (el) { el.value = finals[key]; adjustTextareaHeight(el); }
                    });
                }
                closeTroubleFinalModal();
                updateTroubleRegisterButtons();
                if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares();
                alert(undo ? '완료를 취소했습니다. (조치중)' : '조치 완료 처리되었습니다.');
            });
        })
        .catch(err => {
            console.error(err);
            alert('완료 처리 중 오류가 발생했습니다.');
        })
        .finally(() => {
            btnSubmit.disabled = false;
            btn.disabled = !!troubleManageDeniedReason(getCurrentTroubleItem(), '조치 완료·완료 취소');
        });
}

/* --------------------------------------------------------------------------
   [추가] 상태 표시 위치: 모바일은 창 제목 오른쪽, PC는 관리 줄 왼쪽
   -------------------------------------------------------------------------- */
const troubleStateMobileQuery = window.matchMedia('(max-width: 950px)');

function placeTroubleStateBadge() {
    const badge = document.getElementById('trouble-modal-state');
    const title = document.getElementById('trouble-modal-title');
    if (!badge || !title) return;
    if (!badge.dataset.homeReady) {
        // PC 자리 기억 (관리 줄의 첫 그룹 맨 앞)
        badge.dataset.homeReady = '1';
        badge._home = badge.parentNode;
        badge._homeNext = badge.nextSibling;
    }
    if (troubleStateMobileQuery.matches) {
        if (badge.previousSibling !== title) title.insertAdjacentElement('afterend', badge);
        badge.classList.add('ts-state-in-header');
    } else {
        if (badge.parentNode !== badge._home) badge._home.insertBefore(badge, badge._homeNext);
        badge.classList.remove('ts-state-in-header');
    }
}

if (troubleStateMobileQuery.addEventListener) {
    troubleStateMobileQuery.addEventListener('change', placeTroubleStateBadge);
}

/* --------------------------------------------------------------------------
   [추가] 필수 항목: 사업장 · 설비명
   - 비어 있으면 저장·등록하지 않고 해당 칸을 빨간 테두리로 표시
   -------------------------------------------------------------------------- */
const TROUBLE_REQUIRED = [['customer', '사업장'], ['equip_name', '설비명']];

function clearTroubleRequiredMarks() {
    document.querySelectorAll('#trouble-sheet .ts-required-missing').forEach(el => el.classList.remove('ts-required-missing'));
}

function checkTroubleRequired() {
    clearTroubleRequiredMarks();
    const missing = [];
    let first = null;
    TROUBLE_REQUIRED.forEach(([key, label]) => {
        const el = document.querySelector(`#trouble-sheet [data-sheet="${key}"]`);
        if (!el || String(el.value || '').trim()) return;
        missing.push(label);
        const td = el.closest('td');
        if (td) td.classList.add('ts-required-missing');
        if (!first) first = td || el;
    });
    if (!missing.length) return true;
    alert(`${missing.join(', ')}은(는) 필수 항목입니다.\n목록에서 선택하거나 [직접입력]으로 입력해 주세요.`);
    if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return false;
}

// 값이 들어오면 빨간 표시 해제 (직접 입력 / 목록 선택 모두)
document.addEventListener('input', (e) => {
    const td = e.target && e.target.closest && e.target.closest('#trouble-sheet td.ts-required-missing');
    if (td) td.classList.remove('ts-required-missing');
});
document.addEventListener('change', (e) => {
    const td = e.target && e.target.closest && e.target.closest('#trouble-sheet td.ts-required-missing');
    if (td) td.classList.remove('ts-required-missing');
});

/* --------------------------------------------------------------------------
   [추가] 등록된 Trouble 공유 시트 잠금 / 30분 수정
   - 등록 후에는 시트 내용을 고칠 수 없음 (입력 칸 읽기 전용, 추가·삭제·첨부 버튼 숨김)
   - 관리자 이상이 [수정]을 누르면 30분 동안 수정 가능, 버튼은 [수정완료 (남은 시간)]
   - [수정완료]: 저장 후 바로 수정 종료 / 30분이 지나면 자동 저장 후 종료
   - 창을 닫거나 다른 Trouble을 열면 저장하지 않고 수정 종료
   -------------------------------------------------------------------------- */
const TROUBLE_EDIT_MINUTES = 30;
let troubleEditSession = null; // { id, endAt, timer }

function isTroubleSheetLocked() {
    const modal = document.getElementById('trouble-detail-modal');
    return !!(modal && modal.classList.contains('ts-locked'));
}

function setTroubleSheetLocked(locked) {
    const modal = document.getElementById('trouble-detail-modal');
    const sheet = document.getElementById('trouble-sheet');
    if (!modal || !sheet) return;
    if (locked === modal.classList.contains('ts-locked')) return;
    modal.classList.toggle('ts-locked', locked);
    sheet.querySelectorAll('input, textarea, select').forEach(el => {
        if (el.type === 'hidden') return;
        if (locked) {
            el.dataset.lockPrevRo = el.readOnly ? '1' : '';
            el.dataset.lockPrevDis = el.disabled ? '1' : '';
            if (el.tagName === 'SELECT' || el.type === 'file' || el.type === 'checkbox') el.disabled = true;
            else el.readOnly = true;
        } else {
            if ('lockPrevRo' in el.dataset) el.readOnly = el.dataset.lockPrevRo === '1';
            if ('lockPrevDis' in el.dataset) el.disabled = el.dataset.lockPrevDis === '1';
            delete el.dataset.lockPrevRo;
            delete el.dataset.lockPrevDis;
        }
    });
    // 첨부 파일 선택 칸은 시트 밖에 있을 수도 있어 따로 처리
    const fileInput = document.getElementById('trouble-modal-image');
    if (fileInput && !sheet.contains(fileInput)) fileInput.disabled = locked;
    syncSheetEditorsLock(); // [추가] 글·이미지 입력창도 잠금
}

function formatTroubleEditRemain() {
    if (!troubleEditSession) return '';
    const sec = Math.max(0, Math.round((troubleEditSession.endAt - Date.now()) / 1000));
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

// [수정] 수정 가능 시간은 브라우저에 저장 → 창을 닫았다 열어도 남은 시간 유지
// [수정] 수정 가능 시간은 서버에 저장 (edit_until_ms)
//  - 관리자가 [수정]을 누르면 30분 동안 누구나(일반 계정 포함) 수정 가능
//  - 창을 닫았다 열거나 다른 기기에서 열어도 남은 시간 그대로
function troubleEditRequest(id, action) {
    return fetch('/api/trouble/etc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
        body: JSON.stringify({ action, payload: { id } })
    }).then(res => res.json()).then(data => {
        if (data.status !== 'success') throw new Error(data.message || '처리 실패');
        return data;
    });
}

// 화면 타이머만 멈춤 (수정 가능 시간은 서버 기준)
function stopTroubleEditSession() {
    if (troubleEditSession && troubleEditSession.timer) clearInterval(troubleEditSession.timer);
    troubleEditSession = null;
}

function runTroubleEditTimer() {
    if (!troubleEditSession) return;
    if (troubleEditSession.timer) clearInterval(troubleEditSession.timer);
    troubleEditSession.timer = setInterval(() => {
        if (!troubleEditSession) return;
        // 서버 종료 5초 전에 자동 저장 (시간이 지나면 서버가 저장을 거부하므로)
        if (troubleEditSession.endAt - Date.now() <= 5000) {
            if (troubleEditSession.expired) return;
            troubleEditSession.expired = true;
            finishTroubleEditSession(true); // 30분 지남: 자동 저장 후 종료
            return;
        }
        const btnEditDone = document.getElementById('btn-edit-done-trouble');
        if (btnEditDone) btnEditDone.textContent = `수정완료 (${formatTroubleEditRemain()})`;
    }, 1000);
}

// 창을 열 때: 서버에 남은 수정 시간이 있으면 이어서 수정 (계정 권한 상관없음)
function resumeTroubleEditSession() {
    stopTroubleEditSession();
    const t = getCurrentTroubleItem();
    if (!t) return;
    const endAt = Number(t.edit_until_ms || 0);
    const done = t.status === '조치완료' || t.status === '기록완료';
    if (!endAt || endAt <= Date.now() || !t.registered_at || done) return;
    troubleEditSession = { id: t.id, endAt, timer: null, expired: false };
    runTroubleEditTimer();
}

function startTroubleEditSession() {
    const t = getCurrentTroubleItem();
    if (!t) return;
    const id = t.id;
    troubleEditRequest(id, 'EDIT_START')
        .then(() => fetchEtcIssues())
        .then(() => {
            const modal = document.getElementById('trouble-detail-modal');
            if (!modal || String(modal.dataset.troubleId) !== String(id)) return;
            resumeTroubleEditSession();
            updateTroubleRegisterButtons();
            alert(`지금부터 ${TROUBLE_EDIT_MINUTES}분 동안 수정할 수 있습니다. (그 동안은 일반 계정도 수정 가능)\n다 고친 뒤 [수정완료]를 누르면 저장되고 수정이 끝납니다.\n(${TROUBLE_EDIT_MINUTES}분이 지나면 자동으로 저장하고 수정을 마칩니다.)`);
        })
        .catch(err => alert('수정을 시작하지 못했습니다: ' + err.message));
}

// auto: 30분이 지나 자동으로 마치는 경우 (확인 창 없이 저장)
// [수정] 직접 [수정완료]: 선택 창 [저장 후 수정완료] / [저장 안 하고 수정완료] / [취소]
async function finishTroubleEditSession(auto) {
    if (!troubleEditSession) return;
    if (!auto) {
        const name = sessionStorage.getItem('userName') || sessionStorage.getItem('userId') || '로그인 사용자';
        const modal = document.getElementById('trouble-detail-modal');
        const message = `최종 수정한 사람(${name})과 시각이 수정 이력으로 남습니다.`;
        const choice = typeof window.showEditDoneChoice === 'function'
            ? await window.showEditDoneChoice({ title: '수정완료', message, dirty: !!(modal && modal.dataset.dirty === '1') })
            : (confirm(`수정한 내용을 저장하고 수정을 마칩니다.\n수정완료 하시겠습니까?`) ? 'save' : '');
        if (!choice || !troubleEditSession) return;
        if (choice === 'discard') { discardTroubleEditSession(); return; }
    }
    if (!checkTroubleImagesReady()) return;
    if (!checkTroubleRequired()) {
        if (auto) alert(`수정 시간(${TROUBLE_EDIT_MINUTES}분)이 끝나가지만 필수 항목이 비어 있어 저장하지 못했습니다.`);
        return;
    }
    const id = troubleEditSession.id;
    const btnDone = document.getElementById('btn-edit-done-trouble');
    if (btnDone) btnDone.disabled = true;
    saveTroubleDetail({ keepOpen: true }).then(ok => {
        if (!ok) {
            if (btnDone) btnDone.disabled = false;
            if (auto) alert(`수정 시간(${TROUBLE_EDIT_MINUTES}분)이 끝나 저장하려 했지만 저장하지 못했습니다.`);
            return null;
        }
        return troubleEditRequest(id, 'EDIT_END').catch(e => console.error(e)).then(() => fetchEtcIssues()).then(() => {
            stopTroubleEditSession();
            updateTroubleRegisterButtons(); // 시트 다시 잠금, [수정완료] → [수정]
            if (typeof window.loadHomeTroubleShares === 'function') window.loadHomeTroubleShares();
            alert(auto
                ? `수정 시간(${TROUBLE_EDIT_MINUTES}분)이 지나 지금까지 고친 내용을 저장하고 수정을 마쳤습니다.`
                : '수정되었습니다.');
        });
    });
}

// [추가] 저장 안 하고 수정완료: 수정을 끝내고 마지막으로 저장한 내용으로 다시 표시
function discardTroubleEditSession() {
    if (!troubleEditSession) return;
    const id = troubleEditSession.id;
    const modal = document.getElementById('trouble-detail-modal');
    const source = (modal && modal.dataset.source) || 'etc';
    const btnDone = document.getElementById('btn-edit-done-trouble');
    if (btnDone) btnDone.disabled = true;
    troubleEditRequest(id, 'EDIT_END')
        .catch(e => console.error(e))
        .then(() => fetchEtcIssues())
        .then(() => {
            stopTroubleEditSession();
            const sameOpen = modal && modal.style.display !== 'none' && String(modal.dataset.troubleId) === String(id);
            if (sameOpen) openTroubleModal('edit', id, source); // 저장된 내용으로 다시 채움 (시트 다시 잠금)
            else updateTroubleRegisterButtons();
            alert('저장하지 않고 수정을 마쳤습니다.');
        })
        .catch(err => alert('수정을 마치지 못했습니다: ' + err.message))
        .finally(() => { if (btnDone) btnDone.disabled = false; });
}
