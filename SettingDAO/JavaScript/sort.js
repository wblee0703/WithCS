window.isSortPageRestoring = false;
/* ==========================================================================
   1. 초기화 (Initialization)
   ========================================================================== */
// [추가] 프론트엔드 작업 보안 감사 로그 백엔드 전송 함수
function logActionToServer(action, details, target = "") {
    fetch('/api/log/action', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': getCookie('csrf_token')
        },
        body: JSON.stringify({ action: action, details: details, target: target })
    }).catch(err => console.error('Failed to log action to server:', err));
}

// [1.1] DOM 로드 시 초기화 및 외부 클릭 감지
document.addEventListener('DOMContentLoaded', () => {
    // [추가] 페이지 로드 즉시 필터 캐시 존재 시 복원 락을 미리 활성화하여 타이밍 오염 방지
    try {
        const lastSortFilters = localStorage.getItem('lastSortFilters');
        if (lastSortFilters) {
            window.isSortPageRestoring = true;
        }
    } catch (e) { }

    if (window.isDataLoaded) {
        initSortPage();
    } else {
        window.addEventListener('DataLoaded', initSortPage);
    }

    // 드롭다운 외부 클릭 시 닫기
    const closeDropdownsOnOutsideClick = (e) => {
        document.querySelectorAll('.log-select-dropdown').forEach(d => {
            const wrapper = d.closest('.log-select-wrapper');
            if (wrapper && !wrapper.contains(e.target)) {
                d.style.display = 'none';
                d.classList.remove('show');
            }
        });
    };
    document.addEventListener('click', closeDropdownsOnOutsideClick);
    document.addEventListener('touchstart', closeDropdownsOnOutsideClick, { passive: true });
});

// [1.2] 로컬 데이터 안전 조회 헬퍼: 모든 형태의 로컬 데이터를 안전하게 병합하여 가져옴
function getSortDeviceData() {
    // 100% DB 동기화 방식에 맞춰 localStorage의 순수 device_data 맵핑 객체만 사용
    return JSON.parse(localStorage.getItem('device_data')) || {};
}

// [1.4] 전체 선택 상태인지 판별하는 공통 헬퍼 함수
function isAllSelected(selectId, filtersArray) {
    const selectEl = document.getElementById(selectId);
    if (!selectEl) return false;
    const validOptions = Array.from(selectEl.options).filter(o => o.value);
    if (validOptions.length === 0) return true; // 옵션이 없으면 전체 통과로 간주
    return filtersArray && filtersArray.length >= validOptions.length;
}

// [1.3] 정렬(검색) 페이지 메인 초기화 (캐시 복원 및 필터 세팅)
function initSortPage() {
    let data = getSortDeviceData();
    if (!data || Object.keys(data).length === 0) {
        if (!window.sortInitRetries) window.sortInitRetries = 0;
        if (window.sortInitRetries < 50) { // 최대 5초 대기
            window.sortInitRetries++;
            setTimeout(initSortPage, 100);
            return;
        }
    }

    // [추가] 중복 이벤트 실행 방지 (필터 꼬임 원천 차단)
    if (window.isSortPageInitialized) return;
    window.isSortPageInitialized = true;

    setupSortFilters();
    setupSortEvents();
    setupSortResizer();
    setupSortStatTabs(); // [추가] 데이터 통계 묶음 선택
    setupSortSidebarToggle(); // [추가] Sort 메뉴 접기/펼치기

    // 마지막 검색 필터 복원
    try {
        const lastSortFilters = JSON.parse(localStorage.getItem('lastSortFilters'));
        if (lastSortFilters) {
            window.isSortPageRestoring = true;
            const periodType = document.getElementById('sort-period-type');
            if (periodType && lastSortFilters.periodType) {
                periodType.value = lastSortFilters.periodType;
                periodType.dispatchEvent(new Event('change'));
            }

            if (lastSortFilters.monthInput) {
                const mi = document.getElementById('sort-month-input');
                if (mi) mi.value = lastSortFilters.monthInput;
            }
            if (lastSortFilters.yearInput) {
                const yi = document.getElementById('sort-year-input');
                if (yi) {
                    const exists = Array.from(yi.options).some(o => o.value == lastSortFilters.yearInput);
                    if (!exists) yi.insertAdjacentHTML('beforeend', `<option value="${lastSortFilters.yearInput}">${lastSortFilters.yearInput}년</option>`);
                    yi.value = lastSortFilters.yearInput;
                }
            }
            if (lastSortFilters.startDate) {
                const si = document.getElementById('sort-start-date');
                if (si) si.value = lastSortFilters.startDate;
            }
            if (lastSortFilters.endDate) {
                const ei = document.getElementById('sort-end-date');
                if (ei) ei.value = lastSortFilters.endDate;
            }

            if (lastSortFilters.keywordInputVal) {
                const ki = document.getElementById('sort-keyword');
                if (ki) ki.value = lastSortFilters.keywordInputVal;
            }

            // [개선] 다중 선택 드롭다운 상태 완벽 복원
            const applyCustomMultiSelect = (selectId, values) => {
                if (!values) return;
                const list = document.getElementById(`${selectId}-list`);
                const selectEl = document.getElementById(selectId);

                // [추가] 과거 '전체 해제' 상태가 '전체 검색'으로 동작하던 캐시 데이터 호환성 보정
                // 값이 없으면 0건이 검색되도록 로직이 수정되었으므로, 빈 배열 캐시를 불러올 경우 전체 선택 상태로 강제 복원
                if (values.length === 0 && selectEl) {
                    values = Array.from(selectEl.options).map(o => o.value).filter(v => v);
                }

                if (selectEl) {
                    Array.from(selectEl.options).forEach(opt => {
                        opt.selected = values.includes(opt.value);
                    });
                }
                if (list) {
                    list.querySelectorAll('.log-select-item').forEach(el => {
                        if (values.includes(el.dataset.value)) {
                            el.classList.add('selected');
                        } else {
                            el.classList.remove('selected');
                        }
                    });
                    const trigger = document.getElementById(`${selectId}-trigger`);
                    const selected = Array.from(list.querySelectorAll('.log-select-item.selected'));
                    const totalItems = list.querySelectorAll('.log-select-item').length;

                    if (trigger) {
                        const placeholder = trigger.dataset.placeholder || '전체';
                        if (totalItems > 0 && selected.length === totalItems) {
                            trigger.textContent = placeholder;
                            trigger.style.color = 'var(--c-text)';
                        } else if (selected.length === 0) {
                            trigger.textContent = '선택 없음';
                            trigger.style.color = 'var(--c-text-muted)';
                        } else if (selected.length === 1) {
                            trigger.textContent = selected[0].querySelector('.item-text').textContent;
                            trigger.style.color = 'var(--c-text)';
                        } else {
                            trigger.textContent = `${selected[0].querySelector('.item-text').textContent} 외 ${selected.length - 1}개`;
                            trigger.style.color = 'var(--c-text)';
                        }
                    }
                }
            };

            setTimeout(() => {
                try {
                    let data = getSortDeviceData();

                    applyCustomMultiSelect('sort-site-select', lastSortFilters.siteFilters);
                    const sites = getMultiValues('sort-site-select');
                    updateSortBuildingSelect(sites);
                    applyCustomMultiSelect('sort-building-select', lastSortFilters.buildingFilters);
                    const buildings = getMultiValues('sort-building-select');

                    updateSortModelSelect(sites, buildings, data);
                    applyCustomMultiSelect('sort-model-select', lastSortFilters.modelFilters);
                    const models = getMultiValues('sort-model-select');

                    updateSortEquipSelect(sites, buildings, models, data);
                    applyCustomMultiSelect('sort-equip-select', lastSortFilters.equipFilters);

                    applyCustomMultiSelect('sort-type-select', lastSortFilters.typeFilters);
                    const types = getMultiValues('sort-type-select');

                    updateSortDetailTypeSelect(types);
                    applyCustomMultiSelect('sort-detail-type-select', lastSortFilters.detailTypeFilters);
                    const detailTypes = getMultiValues('sort-detail-type-select');

                    updateSortDetailType2Select(types, detailTypes);
                    applyCustomMultiSelect('sort-detail-type2-select', lastSortFilters.detailType2Filters);
                    const detailType2s = getMultiValues('sort-detail-type2-select');

                    updateSortDetailType3Select(types, detailTypes, detailType2s);
                    applyCustomMultiSelect('sort-detail-type3-select', lastSortFilters.detailType3Filters);

                    applyCustomMultiSelect('sort-cost-type-select', lastSortFilters.costTypeFilters);
                    applyCustomMultiSelect('sort-item-detail-type-select', lastSortFilters.itemDetailTypeFilters);

                    if (lastSortFilters.keywordSelected !== undefined) {
                        const kwList = document.getElementById('sort-keyword-list');
                        if (kwList) {
                            kwList.querySelectorAll('.log-select-item').forEach(el => {
                                if (lastSortFilters.keywordSelected.includes((el.dataset.value || '').toLowerCase())) {
                                    el.classList.add('selected');
                                } else {
                                    el.classList.remove('selected');
                                }
                            });
                            updateKeywordTrigger();
                        }
                    }

                    // [요청] 마지막 검색 결과 자동 복원 기능 삭제 (Sort Menu 필터 상태만 유지하고 검색 결과는 대기 상태 유지)
                    window.isSortPageRestoring = false;
                } catch (e) {
                    console.error('Filter restore error:', e);
                    window.isSortPageRestoring = false;
                }
            }, 100);
            return;
        }
    } catch (e) { }

    // 초기 로드 시 '연간' 기준으로 전체 데이터 자동 검색 실행 (저장된 필터가 없을 때)
    const pType = document.getElementById('sort-period-type');
    if (pType) {
        pType.value = 'year';
        pType.dispatchEvent(new Event('change'));
    }

    // [추가] 초기 진입 시 연쇄 업데이트를 통한 하위 필터(건물, 장비 등) 생성 및 전부 선택 활성화 유도
    data = getSortDeviceData(); // [수정] 위에서 선언된 let data 변수를 재사용하여 SyntaxError(중복 선언) 방지
    const sites = Object.keys(data);
    updateSortBuildingSelect(sites);
    updateSortModelSelect(sites, [], data); // 건물 전체
    updateSortEquipSelect(sites, [], [], data); // 모델 전체

    // 구분, 세부구분 초기화
    const types = ['정기', '비정기', '고객대응', '용액제조', '온라인점검'];
    updateSortDetailTypeSelect(types);
    updateSortDetailType2Select(types, []);
    updateSortDetailType3Select(types, [], []);
}

// [1.4] 사이드바 너비 조절(Resizer) 이벤트 설정
// [추가] 데이터 통계 묶음 선택 버튼 (기본 통계 / 장비별 통계 / 월별 통계) - 마지막 선택 기억
function setupSortStatTabs() {
    const tabs = document.querySelectorAll('#sort-stat-tabs .sort-stat-tab');
    if (!tabs.length) return;
    const groups = document.querySelectorAll('#sort-charts-body .sort-stat-group');
    const valid = Array.from(tabs).map(t => t.dataset.group);
    const show = (group) => {
        if (!valid.includes(group)) group = 'basic';
        tabs.forEach(t => t.classList.toggle('active', t.dataset.group === group));
        groups.forEach(g => g.classList.toggle('hidden', g.dataset.group !== group));
        localStorage.setItem('sortStatGroup', group);
    };
    tabs.forEach(t => {
        t.onclick = (e) => {
            e.stopPropagation(); // 카드 헤더 접기/펼치기 동작 방지
            show(t.dataset.group);
        };
    });
    show(localStorage.getItem('sortStatGroup') || 'basic');
}

// [추가] Sort 메뉴 접기/펼치기 (PC 화면, 마지막 상태 기억)
function setupSortSidebarToggle() {
    const btn = document.getElementById('btn-sort-sidebar-toggle');
    const section = document.getElementById('section-sort');
    if (!btn || !section) return;
    const apply = (collapsed) => {
        section.classList.toggle('sort-sidebar-collapsed', collapsed);
        btn.textContent = collapsed ? '▶' : '◀';
        btn.title = collapsed ? 'Sort 메뉴 펼치기' : 'Sort 메뉴 접기';
        btn.setAttribute('aria-label', btn.title);
        localStorage.setItem('sortSidebarCollapsed', collapsed ? '1' : '0');
    };
    btn.onclick = () => apply(!section.classList.contains('sort-sidebar-collapsed'));
    apply(localStorage.getItem('sortSidebarCollapsed') === '1');
}

function setupSortResizer() {
    const resizer = document.getElementById('sidebar-resizer');
    const sidebar = document.querySelector('.dashboard-sidebar');
    if (resizer && sidebar) {
        let isResizing = false;
        resizer.addEventListener('mousedown', () => { isResizing = true; document.body.style.cursor = 'col-resize'; resizer.classList.add('resizing'); });
        document.addEventListener('mousemove', (e) => {
            if (!isResizing) return;
            const newWidth = e.clientX - sidebar.getBoundingClientRect().left;
            if (newWidth > 200 && newWidth < 600) sidebar.style.width = `${newWidth}px`;
        });
        document.addEventListener('mouseup', () => { isResizing = false; document.body.style.cursor = 'default'; resizer.classList.remove('resizing'); });
    }
}

/* ==========================================================================
   2. 커스텀 UI 유틸리티 (Custom UI Utilities)
   ========================================================================== */
// [2.1] 커스텀 다중 선택 드롭다운의 선택된 값 배열 추출
function getMultiValues(selectId) {
    const wrapper = document.getElementById(`${selectId}-wrapper`);
    if (wrapper) {
        const selected = wrapper.querySelectorAll('.log-select-item.selected');
        return Array.from(selected).map(el => el.dataset.value).filter(v => v);
    }
    const sel = document.getElementById(selectId);
    if (sel && sel.value) return [sel.value];
    return [];
}
window.getMultiValues = getMultiValues;

// [2.2] 기본 Select 엘리먼트를 커스텀 체크박스 다중 드롭다운 UI로 변환 및 동기화
function syncCustomMultiSelect(selectId, placeholder = '전체') {
    const selectEl = document.getElementById(selectId);
    if (!selectEl) return;

    let wrapper = document.getElementById(`${selectId}-wrapper`);
    if (!wrapper) {
        selectEl.style.display = 'none';
        wrapper = document.createElement('div');
        wrapper.id = `${selectId}-wrapper`;
        wrapper.className = 'log-select-wrapper full-width';
        wrapper.style.margin = '0';
        wrapper.style.position = 'relative'; // 부모 영역 기준점 설정

        let extraHeader = '';
        if (selectId === 'sort-equip-select') {
            const groups = ['전체', 'SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
            let btns = groups.map(g => `<button type="button" class="btn-gray equip-group-filter-btn sort-filter-btn" data-group="${g}">${g}</button>`).join('');
            extraHeader = `<div id="equip-group-filter-container" class="sort-group-filter-container">${btns}</div>`;
        } else if (selectId === 'sort-site-select') {
            const siteGroups = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
            let btns = siteGroups.map(g => `<button type="button" class="btn-gray site-group-toggle-btn sort-filter-btn" data-group="${g}">${g}</button>`).join('');
            extraHeader = `<div id="site-group-toggle-container" class="sort-group-filter-container">${btns}</div>`;
        }

        const tpl = typeof getTemplateContent === 'function' ? getTemplateContent('sort-multi-select-template') : null;
        if (tpl) {
            const clone = tpl.firstElementChild.cloneNode(true);
            const trigger = clone.querySelector('.log-select-trigger');
            trigger.id = `${selectId}-trigger`;
            trigger.dataset.placeholder = placeholder;
            trigger.textContent = placeholder;

            const dropdown = clone.querySelector('.log-select-dropdown');
            dropdown.id = `${selectId}-dropdown`;
            if (extraHeader) dropdown.insertAdjacentHTML('afterbegin', extraHeader);

            const list = clone.querySelector('.log-select-list');
            list.id = `${selectId}-list`;

            wrapper.appendChild(clone);
        }
        selectEl.parentNode.insertBefore(wrapper, selectEl.nextSibling);

        const trigger = wrapper.querySelector(`#${selectId}-trigger`);
        const dropdown = wrapper.querySelector(`#${selectId}-dropdown`);
        const confirmBtn = wrapper.querySelector('.btn-confirm');
        const selectAllBtn = wrapper.querySelector('.btn-select-all');
        const deselectAllBtn = wrapper.querySelector('.btn-deselect-all');

        trigger.onclick = (e) => {
            e.stopPropagation();
            if (trigger.classList.contains('disabled')) return;
            document.querySelectorAll('.log-select-dropdown').forEach(d => {
                if (d !== dropdown) { d.style.display = 'none'; d.classList.remove('show'); }
            });
            if (dropdown.style.display === 'block') {
                dropdown.style.display = 'none';
                dropdown.classList.remove('show');
            } else {
                dropdown.style.display = 'block';
                dropdown.classList.add('show');
            }
        };

        if (selectAllBtn) {
            selectAllBtn.addEventListener('pointerdown', (e) => {
                e.preventDefault(); // 포커스 아웃 방지
                e.stopPropagation();
                list.querySelectorAll('.log-select-item').forEach(el => {
                    if (el.style.display !== 'none') {
                        el.classList.add('selected');
                    }
                });
                updateTriggerText();
                selectEl.dispatchEvent(new Event('change'));
            });
        }

        if (deselectAllBtn) {
            deselectAllBtn.addEventListener('pointerdown', (e) => {
                e.preventDefault(); // 포커스 아웃 방지
                e.stopPropagation();
                list.querySelectorAll('.log-select-item').forEach(el => {
                    if (el.style.display !== 'none') {
                        el.classList.remove('selected');
                    }
                });
                updateTriggerText();
                selectEl.dispatchEvent(new Event('change'));
            });
        }

        if (selectId === 'sort-equip-select') {
            const filterBtns = wrapper.querySelectorAll('.equip-group-filter-btn');
            const targetList = wrapper.querySelector(`#${selectId}-list`);
            filterBtns.forEach(btn => {
                btn.addEventListener('pointerdown', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const targetGroup = btn.dataset.group;

                    filterBtns.forEach(b => {
                        if (b === btn) { b.classList.remove('btn-gray'); b.classList.add('btn-blue-sm'); }
                        else { b.classList.remove('btn-blue-sm'); b.classList.add('btn-gray'); }
                    });

                    targetList.querySelectorAll('.log-select-item').forEach(item => {
                        if (targetGroup === '전체' || item.dataset.siteGroup === targetGroup) {
                            item.style.display = 'flex';
                        } else {
                            item.style.display = 'none';
                        }
                    });
                });
            });

            const defaultBtn = wrapper.querySelector('.equip-group-filter-btn[data-group="전체"]');
            if (defaultBtn) {
                defaultBtn.classList.remove('btn-gray');
                defaultBtn.classList.add('btn-blue-sm');
            }
        } else if (selectId === 'sort-site-select') {
            const toggleBtns = wrapper.querySelectorAll('.site-group-toggle-btn');
            const targetList = wrapper.querySelector(`#${selectId}-list`);
            toggleBtns.forEach(btn => {
                btn.addEventListener('pointerdown', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const targetGroup = btn.dataset.group;

                    const groupItems = Array.from(targetList.querySelectorAll('.log-select-item')).filter(item => item.dataset.siteGroup === targetGroup);
                    if (groupItems.length === 0) return;

                    const allSelected = groupItems.every(item => item.classList.contains('selected'));

                    groupItems.forEach(el => {
                        if (allSelected) {
                            el.classList.remove('selected');
                        } else {
                            el.classList.add('selected');
                        }
                    });

                    updateTriggerText();
                    selectEl.dispatchEvent(new Event('change'));
                });
            });
        }



        confirmBtn.addEventListener('pointerdown', (e) => {
            e.preventDefault(); // 포커스 아웃 방지
            e.stopPropagation();
            dropdown.style.display = 'none';
            dropdown.classList.remove('show');
        });
    }

    const list = wrapper.querySelector(`#${selectId}-list`);
    const trigger = wrapper.querySelector(`#${selectId}-trigger`);

    const isInitialized = wrapper.dataset.initialized === 'true';
    wrapper.dataset.initialized = 'true';
    const previousKnownValues = JSON.parse(wrapper.dataset.knownValues || '[]');

    if (selectEl.disabled) {
        trigger.classList.add('disabled');
        trigger.style.opacity = '0.5';
        trigger.style.cursor = 'not-allowed';
        trigger.textContent = placeholder;
        list.innerHTML = '';
        wrapper.dataset.knownValues = '[]';
        return;
    } else {
        trigger.classList.remove('disabled');
        trigger.style.opacity = '1';
        trigger.style.cursor = 'pointer';
    }

    const currentSelected = Array.from(list.querySelectorAll('.log-select-item.selected')).map(el => el.dataset.value);
    list.innerHTML = '';

    const options = Array.from(selectEl.options).filter(opt => opt.value);
    if (options.length === 0) {
        list.innerHTML = '<div class="list-empty-msg sort-dropdown-empty">항목이 없습니다.</div>';
        wrapper.dataset.knownValues = '[]';
    } else {
        const currentValues = [];
        let activeGroup = '전체';
        if (selectId === 'sort-equip-select') {
            const activeBtn = wrapper.querySelector('.equip-group-filter-btn.btn-blue-sm');
            if (activeBtn) activeGroup = activeBtn.dataset.group;
        }

        options.forEach(opt => {
            const val = opt.value;
            const text = opt.textContent;
            currentValues.push(val);
            const div = document.createElement('div');
            div.className = 'log-select-item';
            div.dataset.value = val;
            const siteGroup = opt.dataset.siteGroup || '기타사업장';
            div.dataset.siteGroup = siteGroup;

            if (activeGroup !== '전체' && siteGroup !== activeGroup) {
                div.style.display = 'none';
            } else {
                div.style.display = 'flex';
            }

            let isSelected = false;
            if (!isInitialized) {
                isSelected = true; // [수정] 초기 상태에는 모든 항목이 체크되도록 변경
            } else {
                // 이전에 없던 새 항목이 렌더링될 경우 기본적으로 체크되도록 처리
                if (!previousKnownValues.includes(val)) {
                    isSelected = true;
                } else {
                    isSelected = currentSelected.includes(val);
                }
            }

            if (isSelected) div.classList.add('selected');

            const itemTpl = typeof getTemplateContent === 'function' ? getTemplateContent('sort-select-item-template') : null;
            if (itemTpl) {
                // [수정] 템플릿 자체에 log-select-item 클래스가 있어 중첩(2배 뻥튀기)되는 현상 방지
                div.innerHTML = itemTpl.firstElementChild.innerHTML;
                const icon = div.querySelector('.check-icon');
                if (icon) icon.remove();
                const textEl = div.querySelector('.item-text');
                if (textEl) textEl.textContent = text;
            } else {
                div.innerHTML = `<span class="item-text sort-item-text" style="flex: 1; padding-left: 8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(text)}</span>`;
            }

            div.addEventListener('pointerdown', (e) => {
                e.preventDefault(); // 클릭 시 포커스 잃음(blur) 방지로 클릭 이벤트 보장
                e.stopPropagation();
                div.classList.toggle('selected');
                updateTriggerText();
                selectEl.dispatchEvent(new Event('change'));
            });
            list.appendChild(div);
        });
        wrapper.dataset.knownValues = JSON.stringify(currentValues);
    }

    const updateTriggerText = () => {
        const selected = Array.from(list.querySelectorAll('.log-select-item.selected'));
        const totalItems = list.querySelectorAll('.log-select-item').length;

        if (totalItems > 0 && selected.length === totalItems) {
            trigger.textContent = placeholder;
            trigger.style.color = 'var(--c-text)';
        } else if (selected.length === 0) {
            trigger.textContent = '선택 없음'; // [수정] 0개 선택 시 명확한 텍스트로 변경
            trigger.style.color = 'var(--c-text-muted)';
        } else if (selected.length === 1) {
            trigger.textContent = selected[0].querySelector('.item-text').textContent;
            trigger.style.color = 'var(--c-text)';
        } else {
            trigger.textContent = `${selected[0].querySelector('.item-text').textContent} 외 ${selected.length - 1}개`;
            trigger.style.color = 'var(--c-text)';
        }
        trigger.title = selected.map(el => el.querySelector('.item-text').textContent).join('\n');
    };

    wrapper.updateTriggerText = updateTriggerText; // [추가] 외부(전체 선택 버튼 등)에서 트리거 텍스트를 업데이트할 수 있도록 노출
    updateTriggerText();
}

/* ==========================================================================
   3. 필터 설정 및 업데이트 (Filter Setup & Updates)
   ========================================================================== */
// [3.1] 전체 검색 필터 초기화 및 연쇄 변경(Change) 이벤트 설정
function setupSortFilters() {
    const siteSelect = document.getElementById('sort-site-select');
    const buildingSelect = document.getElementById('sort-building-select');
    const modelSelect = document.getElementById('sort-model-select');
    const equipSelect = document.getElementById('sort-equip-select');
    const typeSelect = document.getElementById('sort-type-select');
    const detailTypeSelect = document.getElementById('sort-detail-type-select');

    if (!siteSelect) return;

    let data = getSortDeviceData();

    siteSelect.innerHTML = '<option value="">전체 사업장</option>';
    Object.keys(data).sort().forEach(site => {
        if (!Array.isArray(data[site])) return;

        let siteGroup = '기타사업장';
        try {
            const metaData = JSON.parse(localStorage.getItem(`site_meta_${site}`));
            if (metaData && metaData.group) siteGroup = metaData.group;
        } catch (e) { }

        const opt = document.createElement('option');
        opt.value = site;
        opt.dataset.siteGroup = siteGroup;
        opt.textContent = `[${siteGroup}] ${site}`;
        siteSelect.appendChild(opt);
    });

    siteSelect.addEventListener('change', (e) => {
        const sites = getMultiValues('sort-site-select');
        updateSortBuildingSelect(sites);
        const buildings = getMultiValues('sort-building-select');
        updateSortModelSelect(sites, buildings, data);
        const models = getMultiValues('sort-model-select');
        updateSortEquipSelect(sites, buildings, models, data);
    });

    if (buildingSelect) {
        buildingSelect.addEventListener('change', (e) => {
            const sites = getMultiValues('sort-site-select');
            const buildings = getMultiValues('sort-building-select');
            updateSortModelSelect(sites, buildings, data);
            const models = getMultiValues('sort-model-select');
            updateSortEquipSelect(sites, buildings, models, data);
        });
    }

    if (modelSelect) {
        modelSelect.addEventListener('change', (e) => {
            const sites = getMultiValues('sort-site-select');
            const buildings = getMultiValues('sort-building-select');
            const models = getMultiValues('sort-model-select');
            updateSortEquipSelect(sites, buildings, models, data);
        });
    }

    if (typeSelect) {
        typeSelect.addEventListener('change', () => {
            updateKeywordSuggestions();
            const types = getMultiValues('sort-type-select');
            updateSortDetailTypeSelect(types);
        });
    }

    if (detailTypeSelect) {
        detailTypeSelect.addEventListener('change', () => {
            const types = getMultiValues('sort-type-select');
            const detailTypes = getMultiValues('sort-detail-type-select');
            updateSortDetailType2Select(types, detailTypes);
            const detailType2s = getMultiValues('sort-detail-type2-select');
            updateSortDetailType3Select(types, detailTypes, detailType2s);
        });
    }

    const detailType2Select = document.getElementById('sort-detail-type2-select');
    if (detailType2Select) {
        detailType2Select.addEventListener('change', () => {
            const types = getMultiValues('sort-type-select');
            const detailTypes = getMultiValues('sort-detail-type-select');
            const detailType2s = getMultiValues('sort-detail-type2-select');
            updateSortDetailType3Select(types, detailTypes, detailType2s);
        });
    }

    // 기간 설정 로직
    const periodType = document.getElementById('sort-period-type');
    const monthInput = document.getElementById('sort-month-input');
    const yearInput = document.getElementById('sort-year-input');
    const customInput = document.getElementById('sort-custom-input');
    const startDateInput = document.getElementById('sort-start-date');
    const endDateInput = document.getElementById('sort-end-date');

    // [추가] 기간 설정 드롭다운과 입력창들을 한 줄(가로)에 배치하기 위한 DOM 조작
    if (periodType && periodType.parentElement && !document.getElementById('sort-period-flex-wrapper')) {
        const flexWrapper = document.createElement('div');
        flexWrapper.id = 'sort-period-flex-wrapper';
        flexWrapper.className = 'sort-period-flex-wrapper';

        periodType.parentElement.insertBefore(flexWrapper, periodType);

        periodType.classList.remove('full-width', 'mb-5');
        periodType.classList.add('sort-period-type');
        flexWrapper.appendChild(periodType);

        if (monthInput) {
            monthInput.classList.remove('mt-10');
            monthInput.classList.add('sort-period-input');
            flexWrapper.appendChild(monthInput);
        }
        if (yearInput) {
            yearInput.classList.remove('mt-10');
            yearInput.classList.add('sort-period-input');
            flexWrapper.appendChild(yearInput);
        }
        if (customInput) {
            customInput.classList.remove('mt-10');
            customInput.classList.add('sort-period-custom');
            flexWrapper.appendChild(customInput);
        }
    }

    const currentYear = new Date().getFullYear();
    if (yearInput) {
        for (let y = currentYear; y >= currentYear - 5; y--) {
            yearInput.insertAdjacentHTML('beforeend', `<option value="${y}">${y}년</option>`);
        }
    }

    const today = new Date();
    if (monthInput) monthInput.value = `${currentYear}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    if (startDateInput && endDateInput) {
        const lastMonth = new Date();
        lastMonth.setMonth(today.getMonth() - 1);
        startDateInput.value = lastMonth.toISOString().split('T')[0];
        endDateInput.value = today.toISOString().split('T')[0];
    }

    if (periodType) {
        periodType.addEventListener('change', (e) => {
            if (monthInput) monthInput.style.display = 'none';
            if (yearInput) yearInput.style.display = 'none';
            if (customInput) customInput.style.display = 'none';

            if (e.target.value === 'month') {
                if (monthInput) monthInput.style.display = 'block';
            }
            else if (e.target.value === 'year') {
                if (yearInput) yearInput.style.display = 'block';
            }
            else {
                if (customInput) customInput.style.display = 'flex';
            }
        });
    }

    // 필터 메뉴 초기화 (모든 옵션 로드)
    // 초기 커스텀 다중 선택 UI 동기화
    syncCustomMultiSelect('sort-site-select', '전체 사업장');
    syncCustomMultiSelect('sort-building-select', '전체 건물');
    syncCustomMultiSelect('sort-equip-select', '전체 장비');
    syncCustomMultiSelect('sort-model-select', '전체 모델');
    syncCustomMultiSelect('sort-type-select', '전체 구분');
    syncCustomMultiSelect('sort-detail-type-select', '전체 세부 구분');
    syncCustomMultiSelect('sort-detail-type2-select', '전체 세부 구분 2');
    syncCustomMultiSelect('sort-detail-type3-select', '전체 세부 구분 3');
    syncCustomMultiSelect('sort-item-detail-type-select', '전체 물품 상세');
    syncCustomMultiSelect('sort-cost-type-select', '전체 비용 처리');

    setupSortKeyword();
    addGlobalSelectAllButton(); // [수정] 단일 전체선택 버튼 생성
}

// [추가] 모든 필터를 한 번에 '전체선택'으로 변경하는 단일 버튼 추가
function addGlobalSelectAllButton() {
    const sidebar = document.querySelector('.dashboard-sidebar');
    if (!sidebar || document.getElementById('btn-global-select-all')) return;

    const btn = document.createElement('button');
    btn.id = 'btn-global-select-all';
    btn.type = 'button';
    btn.className = 'btn-blue-sm';
    btn.textContent = '전체 선택';
    btn.style.cssText = 'padding: 4px 8px; font-size: 11px; cursor: pointer; white-space: nowrap; margin-left: auto;';

    btn.onclick = async (e) => {
        e.preventDefault();

        // 연쇄 필터(사업장->건물->장비 등) 업데이트를 고려하여 순차적으로 선택 이벤트 발생
        const selectAllFor = (selectId) => {
            return new Promise(resolve => {
                const wrapper = document.getElementById(`${selectId}-wrapper`);
                const selectEl = document.getElementById(selectId);
                if (wrapper && selectEl && !selectEl.disabled) {
                    const list = wrapper.querySelector('.log-select-list');
                    if (list) {
                        list.querySelectorAll('.log-select-item').forEach(el => {
                            if (el.style.display !== 'none') {
                                el.classList.add('selected');

                                // [추가] 원본 옵션 동기화 보장
                                Array.from(selectEl.options).forEach(o => {
                                    if (o.value === el.dataset.value) o.selected = true;
                                });
                            }
                        });
                        if (typeof wrapper.updateTriggerText === 'function') wrapper.updateTriggerText();
                        selectEl.dispatchEvent(new Event('change'));
                    }
                }
                setTimeout(resolve, 40); // [수정] UI 렌더링 및 연쇄 옵션 생성이 완벽히 끝날 때까지 대기 시간 확보
            });
        };

        // 상위부터 하위 종속 순서로 실행
        await selectAllFor('sort-site-select');
        await selectAllFor('sort-building-select');
        await selectAllFor('sort-model-select');
        await selectAllFor('sort-equip-select');
        await selectAllFor('sort-type-select');
        await selectAllFor('sort-detail-type-select');
        await selectAllFor('sort-detail-type2-select');
        await selectAllFor('sort-detail-type3-select');
        await selectAllFor('sort-item-detail-type-select');
        await selectAllFor('sort-cost-type-select');

        // [추가] 항목/내용 검색 드롭다운(키워드 리스트) 전체 선택 적용
        const keywordList = document.getElementById('sort-keyword-list');
        if (keywordList) {
            keywordList.querySelectorAll('.log-select-item').forEach(el => {
                if (el.style.display !== 'none') {
                    el.classList.add('selected');
                }
            });
            if (typeof updateKeywordTrigger === 'function') updateKeywordTrigger();
        }
    };

    // [수정] 'Sort Menu' 제목을 찾아 우측에 버튼 배치
    let targetHeader = null;
    const headings = sidebar.querySelectorAll('h1, h2, h3, h4, h5, h6, .sidebar-title');
    for (let h of headings) {
        if (h.textContent.includes('Sort Menu') || h.textContent.includes('SORT')) {
            targetHeader = h;
            break;
        }
    }

    if (targetHeader) {
        targetHeader.style.display = 'flex';
        targetHeader.style.justifyContent = 'space-between';
        targetHeader.style.alignItems = 'center';
        targetHeader.appendChild(btn);
    } else {
        const wrapper = document.createElement('div');
        wrapper.style.display = 'flex';
        wrapper.style.justifyContent = 'flex-end';
        wrapper.style.marginBottom = '10px';
        wrapper.appendChild(btn);
        sidebar.insertBefore(wrapper, sidebar.firstChild);
    }
}

// [3.2] 결과 내 텍스트 검색창(Keyword) 드롭다운 이벤트 설정
function setupSortKeyword() {
    const dropdown = document.getElementById('sort-keyword-dropdown');
    const confirmBtn = document.getElementById('btn-sort-keyword-confirm');
    const selectAllBtn = document.getElementById('btn-sort-keyword-select-all');
    const deselectBtn = document.getElementById('btn-sort-keyword-deselect');
    const input = document.getElementById('sort-keyword');

    if (input && dropdown) {
        const showDropdown = (e) => {
            e.stopPropagation();
            document.querySelectorAll('.log-select-dropdown').forEach(d => {
                if (d !== dropdown) { d.style.display = 'none'; d.classList.remove('show'); }
            });
            dropdown.style.display = 'block';
            dropdown.classList.add('show');
            updateKeywordSuggestions();
        };

        input.onclick = showDropdown;
        input.onfocus = showDropdown;

        if (selectAllBtn) {
            selectAllBtn.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const list = document.getElementById('sort-keyword-list');
                if (list) {
                    list.querySelectorAll('.log-select-item').forEach(el => {
                        if (el.style.display !== 'none') {
                            el.classList.add('selected');
                        }
                    });
                    updateKeywordTrigger();
                }
            });
        }

        if (deselectBtn) {
            deselectBtn.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const list = document.getElementById('sort-keyword-list');
                if (list) {
                    list.querySelectorAll('.log-select-item').forEach(el => {
                        el.classList.remove('selected');
                    });
                    updateKeywordTrigger();
                }
            });
        }

        if (confirmBtn) {
            confirmBtn.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropdown.style.display = 'none';
                dropdown.classList.remove('show');
                updateKeywordTrigger();
            });
        }

        input.oninput = () => {
            dropdown.style.display = 'block';
            dropdown.classList.add('show');
            const list = document.getElementById('sort-keyword-list');
            if (list) {
                const kw = input.value.trim().toLowerCase();
                list.querySelectorAll('.log-select-item').forEach(el => {
                    if (el.dataset.value.toLowerCase().includes(kw)) {
                        el.style.display = 'flex';
                    } else {
                        el.style.display = 'none';
                    }
                });
            }
        };
        input.onkeypress = (e) => {
            if (e.key === 'Enter') {
                dropdown.style.display = 'none';
                dropdown.classList.remove('show');
                updateKeywordTrigger();
                performSortSearch();
            }
        };
    }
}

// [3.3] 텍스트 검색창 제안(자동완성) 목록 업데이트
function updateKeywordSuggestions() {
    const keywordList = document.getElementById('sort-keyword-list');
    if (!keywordList) return;

    const isInitialized = keywordList.dataset.initialized === 'true';
    keywordList.dataset.initialized = 'true';

    const suggestionItems = [
        "현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상",
        "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"
    ];

    // [추가] 관리자가 등록한 전체 물품 DB(admin_items)를 제안 박스에 병합하여 검색 편의성 강화
    const adminItems = JSON.parse(localStorage.getItem('admin_items')) || [];
    adminItems.forEach(item => {
        const displayName = item.code || item.part; // [수정] 물품명 대신 코드명 우선 노출
        if (displayName && !suggestionItems.includes(displayName)) {
            suggestionItems.push(displayName);
        }
    });

    const currentSelected = Array.from(keywordList.querySelectorAll('.log-select-item.selected')).map(el => el.dataset.value);
    keywordList.innerHTML = '';

    Array.from(suggestionItems).sort().forEach(content => {
        const div = document.createElement('div');
        div.className = 'log-select-item';

        let isSelected = false;
        if (!isInitialized) {
            isSelected = true; // [개선] 초기 상태에서는 전체 선택이 기본값으로 동작하도록 수정
        } else {
            isSelected = currentSelected.includes(content);
        }

        if (isSelected) div.classList.add('selected');
        div.dataset.value = content;

        const itemTpl = typeof getTemplateContent === 'function' ? getTemplateContent('sort-select-item-template') : null;
        if (itemTpl) {
            div.innerHTML = itemTpl.firstElementChild.innerHTML;
            const icon = div.querySelector('.check-icon');
            if (icon) icon.remove();
            const textEl = div.querySelector('.item-text');
            if (textEl) textEl.textContent = content;
        } else {
            div.innerHTML = `<span class="item-text sort-item-text" style="flex: 1; padding-left: 8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(content)}</span>`;
        }
        div.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            div.classList.toggle('selected');
            updateKeywordTrigger();
        });
        keywordList.appendChild(div);
    });

    updateKeywordTrigger();
}

// [3.4] 텍스트 검색창 선택 결과 텍스트(트리거 문구) 업데이트
function updateKeywordTrigger() {
    const input = document.getElementById('sort-keyword');
    const list = document.getElementById('sort-keyword-list');
    if (!input) return;

    const selected = Array.from(list ? list.querySelectorAll('.log-select-item.selected') : []);
    const total = list ? list.querySelectorAll('.log-select-item').length : 0;

    if (total > 0 && selected.length === total) {
        input.value = '';
        input.placeholder = '항목/내용 검색 (전체)';
        input.style.color = 'var(--c-text)';
        input.title = '전체 선택됨';
    } else if (selected.length > 0) {
        const uniqueSelected = Array.from(new Set(selected.map(el => el.dataset.value)));
        const text = uniqueSelected.join(', ');
        input.value = uniqueSelected.length > 1 ? `${uniqueSelected[0]} 외 ${uniqueSelected.length - 1}개` : text;
        input.style.color = 'var(--c-blue)';
        input.title = uniqueSelected.join('\n');
    } else {
        input.value = '';
        input.placeholder = '선택 없음';
        input.style.color = 'var(--c-text-muted)';
        input.title = '';
    }
}

// [3.5] 사업장 선택에 따른 건물명 필터 항목 동적 업데이트
function updateSortBuildingSelect(sites) {
    const buildingSelect = document.getElementById('sort-building-select');
    if (!buildingSelect) return;
    buildingSelect.innerHTML = '<option value="">전체 건물</option>';
    if (!sites || sites.length === 0) {
        buildingSelect.disabled = true;
        syncCustomMultiSelect('sort-building-select', '전체 건물');
        return;
    }
    let allBuildings = new Set();
    let hasEmptyBuilding = false;
    let data = getSortDeviceData();

    sites.forEach(site => {
        if (!data[site] || !Array.isArray(data[site])) return;
        data[site].forEach(equip => {
            const key = `details_${site}_${equip}`;
            const detailData = JSON.parse(localStorage.getItem(key)) || {};
            const b = (detailData.setup && detailData.setup.building) ? detailData.setup.building : '';
            if (b) allBuildings.add(b);
            else hasEmptyBuilding = true;
        });
    });

    Array.from(allBuildings).sort().forEach(b => {
        const opt = document.createElement('option');
        opt.value = b;
        opt.textContent = b;
        buildingSelect.appendChild(opt);
    });
    if (hasEmptyBuilding) {
        const opt = document.createElement('option');
        opt.value = '미지정';
        opt.textContent = '미지정 (건물 없음)';
        buildingSelect.appendChild(opt);
    }
    buildingSelect.disabled = false;
    syncCustomMultiSelect('sort-building-select', '전체 건물');
}

// [3.5.5] 사업장, 건물 선택에 따른 모델명 필터 항목 동적 업데이트
function updateSortModelSelect(sites, buildings, data) {
    const modelSelect = document.getElementById('sort-model-select');
    if (!modelSelect) return;

    modelSelect.innerHTML = '<option value="">전체 모델</option>';
    if (!sites || sites.length === 0) {
        modelSelect.disabled = true;
        syncCustomMultiSelect('sort-model-select', '전체 모델');
        return;
    }

    const isBuildingAll = isAllSelected('sort-building-select', buildings);
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    let availableModels = new Set();

    sites.forEach(site => {
        if (!data[site] || !Array.isArray(data[site])) return;
        data[site].forEach(equip => {
            const detailData = JSON.parse(localStorage.getItem(`details_${site}_${equip}`)) || {};
            const setup = detailData.setup || {};
            const equipBuilding = setup.building ? setup.building : '미지정';

            if (!isBuildingAll && buildings && buildings.length > 0 && !buildings.includes(equipBuilding)) return;

            const parts = equip.split('::');
            const equipName = parts[0];
            if (equipName && !equipName.startsWith('기타(ETC)')) {
                const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
                const modelAbbr = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;
                availableModels.add(modelAbbr);
            }
        });
    });

    Array.from(availableModels).sort().forEach(modelAbbr => {
        const opt = document.createElement('option');
        opt.value = modelAbbr;
        opt.textContent = modelAbbr;
        modelSelect.appendChild(opt);
    });

    modelSelect.disabled = false;
    syncCustomMultiSelect('sort-model-select', '전체 모델');
}

// [3.6] 사업장/건물/모델 선택에 따른 장비명 필터 항목 동적 업데이트
function updateSortEquipSelect(sites, buildings, models, data) {
    const equipSelect = document.getElementById('sort-equip-select');
    if (!equipSelect) return;
    equipSelect.innerHTML = '<option value="">전체 장비</option>';

    if (!sites || sites.length === 0) {
        equipSelect.disabled = true;
        syncCustomMultiSelect('sort-equip-select', '전체 장비');
        return;
    }

    const isBuildingAll = isAllSelected('sort-building-select', buildings);
    const isModelAll = isAllSelected('sort-model-select', models);

    // 장비 모델 약어 매핑 (ADMIN 정보 연동)
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];

    sites.forEach(site => {
        if (!data[site] || !Array.isArray(data[site])) return;

        let siteGroup = '기타사업장';
        try {
            const metaData = JSON.parse(localStorage.getItem(`site_meta_${site}`));
            if (metaData && metaData.group) siteGroup = metaData.group;
        } catch (e) { }

        data[site].forEach(equip => {
            if (typeof equip !== 'string') return;
            const detailData = JSON.parse(localStorage.getItem(`details_${site}_${equip}`)) || {};
            const setup = detailData.setup || {};

            const equipBuilding = setup.building ? setup.building : '미지정';
            if (!isBuildingAll && buildings && buildings.length > 0 && !buildings.includes(equipBuilding)) return;

            const parts = equip.split('::');
            const equipName = parts[0];
            const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
            const modelAbbr = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;
            if (!isModelAll && models && models.length > 0 && !models.includes(modelAbbr)) return;

            const serialNo = parts.length > 1 ? parts[1] : '';
            const displayName = modelAbbr;

            const custEquipName = setup.custEquipName || '';
            let displayText = displayName;
            if (custEquipName) {
                displayText += ` [${custEquipName}]`;
            } else if (serialNo) {
                displayText += ` (${serialNo})`;
            }

            const opt = document.createElement('option');
            opt.value = equip;
            opt.dataset.siteGroup = siteGroup;
            opt.textContent = sites.length > 1 ? `${site} - ${displayText}` : displayText;
            equipSelect.appendChild(opt);
        });
    });
    equipSelect.disabled = false;
    syncCustomMultiSelect('sort-equip-select', '전체 장비');
}

// [3.7] 점검 구분에 따른 세부 구분 1 필터 항목 동적 업데이트
function updateSortDetailTypeSelect(types) {
    const detailTypeSelect = document.getElementById('sort-detail-type-select');
    if (!detailTypeSelect) return;

    detailTypeSelect.innerHTML = '<option value="">전체 세부 구분</option>';

    if (!types || types.length === 0) {
        detailTypeSelect.disabled = true;
        syncCustomMultiSelect('sort-detail-type-select', '전체 세부 구분');
        updateSortDetailType2Select([], []);
        return;
    }

    detailTypeSelect.disabled = false;

    const catData = JSON.parse(localStorage.getItem('check_type_categories')) || {};
    let subCategories = new Set();

    const defaultSubCategories = {
        '정기': ['PM 점검'],
        '비정기': ['Alarm', 'Hunting', 'Data / Para 이상', '기타'],
        '고객대응': ['순회 점검', '프로그램 변경 / 평가', '설비 평가', '파티클 필터 교체', '업무 협조', '설비 정상화', '단순조치', '설비 개조', 'Cal 보정', '기타'],
        '용액제조': ['용액제조'],
        '온라인점검': ['온라인점검']
    };

    types.forEach(type => {
        if (defaultSubCategories[type]) {
            defaultSubCategories[type].forEach(cat => subCategories.add(cat));
        }
        Object.keys(catData).forEach(key => {
            if (key.includes(`::${type}`)) {
                catData[key].forEach(cat => subCategories.add(cat));
            }
        });
    });

    Array.from(subCategories).sort().forEach(sub => {
        const opt = document.createElement('option');
        opt.value = sub;
        opt.textContent = sub;
        detailTypeSelect.appendChild(opt);

    });
    syncCustomMultiSelect('sort-detail-type-select', '전체 세부 구분');

    updateSortDetailType2Select(types, getMultiValues('sort-detail-type-select'));
}

// [3.8] '비정기' 점검 구분 선택 시 세부 구분 2 필터 표시 및 항목 동적 업데이트
function updateSortDetailType2Select(types, detailTypes) {
    const detailType2Group = document.getElementById('sort-detail-type2-group');
    const detailType2Select = document.getElementById('sort-detail-type2-select');

    if (!detailType2Select) return;
    detailType2Select.innerHTML = '<option value="">전체 세부 구분 2</option>';

    const isTypeAll = isAllSelected('sort-type-select', types);
    const includesIrregular = isTypeAll || (types && types.includes('비정기'));

    if (!types || types.length === 0 || !includesIrregular) {
        if (detailType2Group) detailType2Group.style.display = 'none';
        detailType2Select.disabled = true;
        syncCustomMultiSelect('sort-detail-type2-select', '전체 세부 구분 2');
        return;
    }
    if (detailType2Group) detailType2Group.style.display = 'block';

    detailType2Select.disabled = false;

    const catData2 = JSON.parse(localStorage.getItem('check_type_categories2')) || {};
    let subCategories2 = new Set();

    // [추가] 세부구분2 기본값 (사용자 정의 데이터가 없을 경우를 대비)
    const defaultSubCategories2 = {
        'Alarm': ['HPLC_알람', 'MFC(Flow)_알람', 'AUTOSOL_알람', '리크센서_알람', 'OVERFLOW_알람', 'ETC_알람', '액추에이터_알람', 'LoadPort_알람', '검출기_알람', 'MCU_알람'],
        'Hunting': ['Air Peak_헌팅', 'HPLC_헌팅', 'Flow_헌팅', 'WD_헌팅', 'BASE_헌팅', 'ETC_헌팅'],
        'Data / Para 이상': ['REF_PORT', 'RT_흔들림', 'HPLC 압력변동', '에어 유량 변동', '미지피크_발생', '콤플렉스_피크', '프로그램_오류', '베이스 값 이상', 'Data 변동', 'Data 전송 이슈', '딜리버리펌프_이슈', '클리닝펌프_이슈', '용액 이슈'],
        '기타': ['배수 펌프 이슈', '구동 이상']
    };

    const isDetailTypeAll = isAllSelected('sort-detail-type-select', detailTypes);

    if (isDetailTypeAll || !detailTypes || detailTypes.length === 0) {
        Object.keys(defaultSubCategories2).forEach(k => {
            defaultSubCategories2[k].forEach(cat => subCategories2.add(cat));
        });
        Object.keys(catData2).forEach(key => {
            if (key.includes('::비정기::')) catData2[key].forEach(cat => subCategories2.add(cat));
        });
    } else {
        detailTypes.forEach(dt => {
            if (defaultSubCategories2[dt]) {
                defaultSubCategories2[dt].forEach(cat => subCategories2.add(cat));
            }
            Object.keys(catData2).forEach(key => {
                if (key.includes(`::비정기::${dt}`)) {
                    catData2[key].forEach(cat => subCategories2.add(cat));
                }
            });
        });
    }

    Array.from(subCategories2).forEach(sub => {
        const opt = document.createElement('option');
        opt.value = sub;
        opt.textContent = sub;
        detailType2Select.appendChild(opt);
    });
    syncCustomMultiSelect('sort-detail-type2-select', '전체 세부 구분 2');
    const detailType2s = getMultiValues('sort-detail-type2-select');
    updateSortDetailType3Select(types, detailTypes, detailType2s);
}

// [3.9] '비정기' 세부 구분 3 필터 항목 동적 업데이트 및 표시
function updateSortDetailType3Select(types, detailTypes, detailType2s) {
    const detailType3Group = document.getElementById('sort-detail-type3-group');
    const detailType3Select = document.getElementById('sort-detail-type3-select');

    if (!detailType3Select) return;
    detailType3Select.innerHTML = '<option value="">전체 세부 구분 3</option>';

    const isTypeAll = isAllSelected('sort-type-select', types);
    const includesIrregular = isTypeAll || (types && types.includes('비정기'));

    if (!types || types.length === 0 || !includesIrregular) {
        if (detailType3Group) detailType3Group.style.display = 'none';
        detailType3Select.disabled = true;
        syncCustomMultiSelect('sort-detail-type3-select', '전체 세부 구분 3');
        return;
    }
    if (detailType3Group) detailType3Group.style.display = 'block';

    detailType3Select.disabled = false;

    const catData3 = JSON.parse(localStorage.getItem('check_type_categories3')) || {};
    let subCategories3 = new Set();

    // 비정기 세부구분3 기본값
    const defaultSubCategories3 = [
        "현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상",
        "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"
    ];

    const isDetailType2All = isAllSelected('sort-detail-type2-select', detailType2s);

    if (isDetailType2All || !detailType2s || detailType2s.length === 0) {
        defaultSubCategories3.forEach(cat => subCategories3.add(cat));
        Object.keys(catData3).forEach(key => {
            if (key.includes('::비정기::')) catData3[key].forEach(cat => subCategories3.add(cat));
        });
    } else {
        detailType2s.forEach(dt2 => {
            defaultSubCategories3.forEach(cat => subCategories3.add(cat));
            Object.keys(catData3).forEach(key => {
                if (key.includes(`::비정기::`) && key.includes(dt2)) {
                    catData3[key].forEach(cat => subCategories3.add(cat));
                }
            });
        });
    }

    Array.from(subCategories3).sort().forEach(sub => {
        const opt = document.createElement('option');
        opt.value = sub;
        opt.textContent = sub;
        detailType3Select.appendChild(opt);
    });
    syncCustomMultiSelect('sort-detail-type3-select', '전체 세부 구분 3');
}

/* ==========================================================================
   4. 이벤트 및 검색 로직 (Events & Search Logic)
   ========================================================================== */
// [4.1] 검색 버튼 클릭 및 엔터키 이벤트 설정
function setupSortEvents() {
    const searchBtn = document.getElementById('btn-sort-search');
    const keywordInput = document.getElementById('sort-keyword');
    const toggleBtn = document.getElementById('btn-toggle-sort-menu');
    const formContainer = document.getElementById('sort-menu-form-container');
    const chartsBody = document.getElementById('sort-charts-body');
    const resultBody = document.getElementById('sort-result-body');

    const expandMobileCards = () => {
        if (window.innerWidth <= 950) {
            // 1. 데이터 통계(차트) 영역 자동 펼침
            if (chartsBody) {
                chartsBody.style.display = 'flex';
                const card = chartsBody.closest('.card');
                if (card) {
                    const collapseBtn = card.querySelector('.btn-collapse');
                    if (collapseBtn) collapseBtn.innerHTML = '▲';
                }
            }
            // 2. 검색 결과 테이블 영역 자동 펼침
            if (resultBody) {
                resultBody.style.display = 'block';
                const card = resultBody.closest('.card');
                if (card) {
                    const collapseBtn = card.querySelector('.btn-collapse');
                    if (collapseBtn) collapseBtn.innerHTML = '▲';
                }
            }
        }
    };

    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            performSortSearch();
            // 모바일 환경(너비 950px 이하)일 때만 "검색 및 정렬" 클릭 시 폼을 접어줍니다.
            if (window.innerWidth <= 950 && formContainer) {
                formContainer.style.display = 'none';
                if (toggleBtn) toggleBtn.textContent = '펼치기';
            }
            expandMobileCards();
        });
    }
    if (keywordInput) keywordInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            performSortSearch();
            // 모바일 환경 엔터 검색 시에도 자동으로 폼을 접어줍니다.
            if (window.innerWidth <= 950 && formContainer) {
                formContainer.style.display = 'none';
                if (toggleBtn) toggleBtn.textContent = '펼치기';
            }
            expandMobileCards();
        }
    });

    if (toggleBtn && formContainer) {
        toggleBtn.addEventListener('click', () => {
            const isHidden = formContainer.style.display === 'none';
            formContainer.style.display = isHidden ? 'block' : 'none';
            toggleBtn.textContent = isHidden ? '접기' : '펼치기';
        });
    }

    // [추가] SORT 결과 기반 Report 출력 버튼 이벤트
    const reportBtn = document.getElementById('btn-sort-report');
    if (reportBtn) {
        reportBtn.addEventListener('click', () => {
            openSortReportModal();
        });
    }

    const reportCopyBtn = document.getElementById('btn-sort-report-copy');
    if (reportCopyBtn) {
        reportCopyBtn.addEventListener('click', () => {
            copySortReportText();
        });
    }

    const reportPrintBtn = document.getElementById('btn-sort-report-print');
    if (reportPrintBtn) {
        reportPrintBtn.addEventListener('click', () => {
            window.print();
        });
    }
}

// [4.2] 핵심 검색 로직: 선택된 필터 조건들을 매칭하여 결과 도출
let isSortSearchRunning = false;

// [추가] 검색 기간 (executeSortSearch 와 같은 기준) - 최근 기간 밖 이력을 미리 받기 위해 사용
function getSortDateRange() {
    const currentYear = new Date().getFullYear();
    const periodType = document.getElementById('sort-period-type') ? document.getElementById('sort-period-type').value : 'custom';
    const monthInput = document.getElementById('sort-month-input');
    const yearInput = document.getElementById('sort-year-input');
    if (periodType === 'month') {
        const monthVal = (monthInput && monthInput.value) ? monthInput.value : `${currentYear}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
        const [y, m] = monthVal.split('-').map(Number);
        return { from: `${y}-${String(m).padStart(2, '0')}-01`, to: `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` };
    }
    if (periodType === 'year') {
        const yearVal = (yearInput && yearInput.value) ? yearInput.value : currentYear.toString();
        return { from: `${yearVal}-01-01`, to: `${yearVal}-12-31` };
    }
    const s = document.getElementById('sort-start-date');
    const e = document.getElementById('sort-end-date');
    return { from: s ? s.value : '', to: e ? e.value : '' };
}

function performSortSearch() {
    if (isSortSearchRunning) return;
    // [추가] 검색 기간이 최근 기간 밖이면 그 기간 이력을 먼저 받음 (시작일이 비어 있으면 처음부터)
    if (typeof window.isLogsRangeReady === 'function') {
        const r = getSortDateRange();
        if (!window.isLogsRangeReady(r.from, r.to)) {
            window.ensureLogsRange(r.from, r.to).then(ok => { if (ok) performSortSearch(); });
            return;
        }
    }
    isSortSearchRunning = true;

    if (typeof window.showLoading === 'function') {
        window.showLoading('로딩 중입니다...');
    }

    setTimeout(() => {
        try {
            executeSortSearch();
        } catch (err) {
            console.error('performSortSearch Error:', err);
        } finally {
            isSortSearchRunning = false;
            if (typeof window.hideLoading === 'function') {
                window.hideLoading();
            }
        }
    }, 40);
}

function executeSortSearch() {
    const siteFilters = getMultiValues('sort-site-select');
    const buildingFilters = getMultiValues('sort-building-select');
    const modelFilters = getMultiValues('sort-model-select');
    const equipFilters = getMultiValues('sort-equip-select');
    const typeFilters = getMultiValues('sort-type-select');
    const detailTypeFilters = getMultiValues('sort-detail-type-select');
    const detailType2Filters = getMultiValues('sort-detail-type2-select');
    const detailType3Filters = getMultiValues('sort-detail-type3-select');
    const itemDetailTypeFilters = getMultiValues('sort-item-detail-type-select');
    const costTypeFilters = getMultiValues('sort-cost-type-select');
    window.chartSelectedSiteFilter = null; // [추가] 새 검색 시 차트 범례 필터 초기화
    const keywordInputEl = document.getElementById('sort-keyword');
    const keywordInputVal = keywordInputEl ? keywordInputEl.value.trim().toLowerCase() : '';
    const keywordList = document.getElementById('sort-keyword-list');
    const keywordItemEls = keywordList ? Array.from(keywordList.querySelectorAll('.log-select-item')) : [];
    const keywordSelected = keywordItemEls.filter(el => el.classList.contains('selected')).map(el => (el.dataset.value || '').toLowerCase());

    const isKeywordAll = keywordItemEls.length > 0 && keywordSelected.length === keywordItemEls.length;
    const isKeywordNone = keywordItemEls.length > 0 && keywordSelected.length === 0;

    let manualKeyword = keywordInputVal;
    if (keywordSelected.length > 0) {
        const firstKw = keywordSelected[0];
        if (keywordSelected.length > 1 && manualKeyword.includes('외') && manualKeyword.includes('개') && manualKeyword.startsWith(firstKw)) {
            manualKeyword = ''; // 드롭다운 자동 생성 문구는 수동 타이핑 검색어에서 제외
        } else if (keywordSelected.length === 1 && manualKeyword === firstKw) {
            manualKeyword = '';
        }
    }
    const isSiteAll = isAllSelected('sort-site-select', siteFilters);
    const isBuildingAll = isAllSelected('sort-building-select', buildingFilters);
    const isModelAll = isAllSelected('sort-model-select', modelFilters);
    const isEquipAll = isAllSelected('sort-equip-select', equipFilters);
    const isTypeAll = isAllSelected('sort-type-select', typeFilters);
    const isDetailTypeAll = isAllSelected('sort-detail-type-select', detailTypeFilters);
    const isDetailType2All = isAllSelected('sort-detail-type2-select', detailType2Filters);
    const isDetailType3All = isAllSelected('sort-detail-type3-select', detailType3Filters);
    const isItemDetailTypeAll = isAllSelected('sort-item-detail-type-select', itemDetailTypeFilters);
    const isCostTypeAll = isAllSelected('sort-cost-type-select', costTypeFilters);

    const currentYear = new Date().getFullYear();
    const periodType = document.getElementById('sort-period-type') ? document.getElementById('sort-period-type').value : 'custom';
    let startDate = '';
    let endDate = '';

    const monthInput = document.getElementById('sort-month-input');
    const yearInput = document.getElementById('sort-year-input');

    if (periodType === 'month') {
        const monthVal = (monthInput && monthInput.value) ? monthInput.value : `${currentYear}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
        if (monthVal) {
            const [y, m] = monthVal.split('-').map(Number);
            startDate = `${y}-${String(m).padStart(2, '0')}-01`;
            const lastDay = new Date(y, m, 0).getDate();
            endDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        }
    } else if (periodType === 'year') {
        const yearVal = (yearInput && yearInput.value) ? yearInput.value : currentYear.toString();
        if (yearVal) {
            startDate = `${yearVal}-01-01`;
            endDate = `${yearVal}-12-31`;
        }
    } else {
        startDate = document.getElementById('sort-start-date') ? document.getElementById('sort-start-date').value : '';
        endDate = document.getElementById('sort-end-date') ? document.getElementById('sort-end-date').value : '';
    }

    // [추가] 마지막 검색 필터 저장
    const currentSortFilters = {
        periodType: periodType,
        monthInput: monthInput ? monthInput.value : '',
        yearInput: yearInput ? yearInput.value : '',
        startDate: startDate,
        endDate: endDate,
        keywordInputVal: keywordInputVal,
        siteFilters: siteFilters,
        buildingFilters: buildingFilters,
        modelFilters: modelFilters,
        equipFilters: equipFilters,
        typeFilters: typeFilters,
        detailTypeFilters: detailTypeFilters,
        detailType2Filters: detailType2Filters,
        detailType3Filters: detailType3Filters,
        itemDetailTypeFilters: itemDetailTypeFilters,
        costTypeFilters: costTypeFilters,
        keywordSelected: keywordSelected
    };
    localStorage.setItem('lastSortFilters', JSON.stringify(currentSortFilters));
    window.sortChartPeriod = { startDate, endDate }; // [추가] 월별 통계의 월 범위 기준

    let results = [];

    let data = getSortDeviceData();
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    const adminItems = JSON.parse(localStorage.getItem('admin_items')) || [];

    if (!data || Object.keys(data).length === 0) {
        renderSortList([]);
        renderSortChart([]);
        return;
    }

    Object.keys(data).forEach(site => {
        if (!Array.isArray(data[site])) return;
        if (!isSiteAll && siteFilters.length === 0) return; // 사용자가 명시적으로 모두 해제한 경우 패스
        if (!isSiteAll && !siteFilters.includes(site)) return; // 전체 선택이 아닐 때만 포함 여부 검사

        let siteGroup = '기타사업장';
        try {
            const metaData = JSON.parse(localStorage.getItem(`site_meta_${site}`));
            if (metaData && metaData.group) siteGroup = metaData.group;
        } catch (e) { }

        if (data[site]) {
            data[site].forEach(equip => {
                if (typeof equip !== 'string') return;
                if (!isEquipAll && equipFilters.length === 0) return;
                if (!isEquipAll && !equipFilters.includes(equip)) return;

                const parts = equip.split('::');
                const equipName = parts[0];
                const isEtcEquip = equipName.startsWith('기타(ETC)') || equipName === '기타';
                const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
                const displayEquipName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;

                if (!isModelAll && !isEtcEquip && modelFilters.length === 0) return;
                if (!isModelAll && !isEtcEquip && !modelFilters.includes(displayEquipName)) return;

                const serialNo = parts.length > 1 ? parts[1] : '';

                const key = `details_${site}_${equip}`;
                const detailData = JSON.parse(localStorage.getItem(key)) || {};
                const custEquipName = (detailData.setup && detailData.setup.custEquipName) ? detailData.setup.custEquipName : '';
                const equipBuilding = (detailData.setup && detailData.setup.building) ? detailData.setup.building : '미지정';
                const equipStatus = (detailData.setup && detailData.setup.equipStatus) ? detailData.setup.equipStatus : '';

                // [추가] 셋업 장비는 데이터 통계 및 검색에서 완전히 제외 (셋업 작업 물품/공수 혼동 방지)
                if (equipStatus === '셋업 장비') return;

                if (!isBuildingAll && !isEtcEquip && buildingFilters.length === 0) return;
                if (!isBuildingAll && !isEtcEquip && !buildingFilters.includes(equipBuilding)) return;

                const checkItemMatch = (itemObj, isLog) => {
                    try {
                        const itemDate = isLog ? itemObj.date : itemObj.scheduledDate;
                        if (!itemDate) return false;
                        if (isLog && itemObj.detailType === '일정변경') return false;

                        const itemType = itemObj.type || '정기'; // 구버전 데이터 누락 대응
                        if (!isTypeAll && typeFilters.length === 0) return false;
                        if (!isTypeAll && !typeFilters.includes(itemType)) return false;
                        if (startDate && itemDate < startDate) return false;
                        if (endDate && itemDate > endDate) return false;

                        let rawDt1 = itemObj.detailType || itemObj.detail_type || (itemType === '정기' ? 'PM 점검' : 'BM 점검');
                        let rawDt2 = itemObj.detailType2 || itemObj.detail_type2 || '';
                        let rawDt3 = itemObj.detailType3 || itemObj.detail_type3 || '';

                        let dt1 = '';
                        let dt2 = '';
                        let dt3 = '';

                        if (rawDt1.includes(' > ')) {
                            const parts = rawDt1.split(' > ').map(p => p.trim());
                            dt1 = parts[0] || '';
                            dt2 = parts[1] || rawDt2 || '';
                            dt3 = parts[2] || rawDt3 || '';
                        } else if (rawDt2.includes(' > ')) {
                            const parts = rawDt2.split(' > ').map(p => p.trim());
                            dt1 = rawDt1.trim();
                            dt2 = parts[0] || '';
                            dt3 = parts[1] || rawDt3 || '';
                        } else {
                            dt1 = rawDt1.trim();
                            dt2 = rawDt2.trim();
                            dt3 = rawDt3.trim();
                        }

                        if (itemType === '비정기' && (!dt3 || dt3 === '미지정' || dt3 === '-')) {
                            const pureContent = itemObj.content || itemObj.code || '';
                            if (pureContent) {
                                const allowedIrregularItems = [
                                    "현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상",
                                    "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"
                                ];
                                const items = window.splitSafetyContent(pureContent);
                                for (const item of items) {
                                    let pureItem = item.replace(/\[.*?\]\s*/g, '').trim();
                                    if (pureItem.includes(' - ')) {
                                        pureItem = pureItem.split(' - ')[0].trim();
                                    }
                                    if (pureItem && allowedIrregularItems.includes(pureItem)) {
                                        dt3 = pureItem;
                                        break;
                                    }
                                }
                            }
                        }

                        if (!dt2) dt2 = '미지정';
                        if (!dt3) dt3 = '미지정';

                        if (!isDetailTypeAll && detailTypeFilters.length === 0) return false;
                        if (!isDetailTypeAll && !detailTypeFilters.includes(dt1)) return false;
                        if (itemType === '비정기') {
                            if (!isDetailType2All && detailType2Filters.length === 0) return false;
                            if (!isDetailType2All && !detailType2Filters.includes(dt2)) return false;
                            if (!isDetailType3All && detailType3Filters.length === 0) return false;
                            if (!isDetailType3All && !detailType3Filters.includes(dt3)) return false;
                        }

                        const pureContent = itemObj.content || itemObj.code || '';

                        const workerText = itemObj.worker || '';

                        let baseParsedCostType = '';
                        const baseCostMatch = pureContent.match(/\[(.*?)\]/);
                        if (baseCostMatch) baseParsedCostType = baseCostMatch[1];
                        const rowCostType = itemObj.costType || itemObj.itemCost || baseParsedCostType || '유상';

                        if (!isCostTypeAll && costTypeFilters.length === 0) return false;
                        if (!isItemDetailTypeAll && itemDetailTypeFilters.length === 0) return false;

                        const rawItemsList = window.splitSafetyContent(pureContent);
                        let matchedRawItems = [];
                        let matchedItemDetailType = '';

                        const mapPartToCode = (rawItem) => {
                            if (!rawItem) return '';
                            let costPrefix = '';
                            let rest = rawItem.trim();
                            const costMatch = rest.match(/^\[(.*?)\]\s*(.*)$/);
                            if (costMatch) {
                                costPrefix = `[${costMatch[1]}] `;
                                rest = costMatch[2].trim();
                            }

                            // [추가] '내용 없음'이나 '장비 점검'은 어떠한 경우에도 비용 라벨을 붙이지 않음
                            if (rest === '내용 없음' || rest === '장비 점검' || rest === '-') {
                                return rest;
                            }

                            let prefix = '';
                            let purePart = rest;
                            if (rest.includes(' - ')) {
                                const parts = rest.split(' - ');
                                prefix = parts[0].trim() + ' - ';
                                purePart = parts[1].trim();
                            }

                            let spec = '';
                            const specMatch = purePart.match(/ \[(.*?)\]$/) || purePart.match(/\[(.*?)\]$/);
                            if (specMatch) {
                                spec = specMatch[0];
                                purePart = purePart.replace(specMatch[0], '').trim();
                            }

                            if (purePart === '내용 없음' || purePart === '장비 점검' || purePart === '-') {
                                return purePart;
                            }

                            const matchItem = adminItems.find(ai => ai.part === purePart || ai.code === purePart);
                            const displayPart = (matchItem && matchItem.code) ? matchItem.code : purePart;

                            return `${costPrefix}${prefix}${displayPart}${spec}`;
                        };

                        const rowSearchTargetBase = `${workerText} ${displayEquipName} ${serialNo} ${custEquipName} ${siteGroup} ${site} ${equipBuilding} ${itemType} ${dt1} ${dt2} ${buildSortMemoText(itemObj)}`.toLowerCase();

                        for (const rawItem of rawItemsList) {
                            let isItemMatch = true;

                            // 1. 개별 아이템의 비용 처리 필터
                            let itemCostType = rowCostType;
                            const itemCostMatch = rawItem.match(/^\[(.*?)\]/);
                            if (itemCostMatch) itemCostType = itemCostMatch[1];

                            if (!isCostTypeAll && !costTypeFilters.includes(itemCostType)) {
                                isItemMatch = false;
                            }

                            // [추가] 셋업 작업 관련 물품/공수 혼동 방지를 위해 '무상(셋업)' 등 셋업 물품 제외
                            if (itemCostType === '무상(셋업)' || itemCostType.includes('셋업')) {
                                isItemMatch = false;
                            }

                            // 2. 개별 아이템의 세부 구분(물품 상세) 필터
                            let cleanContent = rawItem.replace(/\[.*?\]\s*/g, '').replace(/\[지연\]/g, '').trim();
                            let partsToCheck = [cleanContent];
                            if (cleanContent.includes(' - ')) {
                                const parts = cleanContent.split(' - ');
                                partsToCheck = [parts[0].trim()];
                                if (parts.length > 1) partsToCheck.push(parts[1].trim());
                            }

                            let itemDt = '미지정';
                            let itemKeywords = itemObj.code || '';

                            for (let pt of partsToCheck) {
                                const specMatch = pt.match(/ \[(.*?)\]$/);
                                if (specMatch) pt = pt.replace(specMatch[0], '');

                                const matchItem = adminItems.find(ai => ai.part === pt || ai.code === pt);
                                if (matchItem) {
                                    let dt = matchItem.detailType;
                                    if (dt === '선택 안함' || dt === '') dt = '미지정';
                                    itemDt = dt;
                                    itemKeywords += ` ${matchItem.code || ''} ${matchItem.partno || ''} ${matchItem.part || ''}`;
                                    break;
                                }
                            }

                            if (!isItemDetailTypeAll && itemDetailTypeFilters.length > 0) {
                                const isMatchDt = itemDetailTypeFilters.includes(itemDt) || (itemDt === '미지정' && itemDetailTypeFilters.some(f => f.includes('미지정')));
                                if (!isMatchDt) {
                                    isItemMatch = false;
                                }
                            }

                            // 3. 개별 아이템의 텍스트(키워드) 필터
                            if (isItemMatch) {
                                if (isKeywordNone && !manualKeyword) {
                                    isItemMatch = false;
                                } else if (!isKeywordAll || manualKeyword) {
                                    // [개선] 매뉴얼 키워드(타이핑)일 때는 전체 정보를 검색하고, 
                                    // 드롭다운 선택 키워드일 때는 물품 관련 정보에 대해서만 엄격하게 매칭하여, 
                                    // 선택 해제된 항목이 사업장명('기타사업장' 등)과 같은 다른 메타데이터와 겹쳐서 필터링을 우회하는 현상 차단
                                    const globalSearchTarget = `${rawItem} ${cleanContent} ${itemKeywords} ${itemCostType} ${itemDt} ${rowSearchTargetBase}`.toLowerCase();
                                    const itemSpecificTarget = `${rawItem} ${cleanContent} ${itemKeywords} ${itemCostType} ${itemDt}`.toLowerCase();

                                    if (manualKeyword) {
                                        const kws = manualKeyword.split(/\s+/);
                                        if (!kws.every(kw => globalSearchTarget.includes(kw))) {
                                            isItemMatch = false;
                                        }
                                    } else if (keywordSelected.length > 0) {
                                        if (!keywordSelected.some(kw => itemSpecificTarget.includes(kw))) {
                                            isItemMatch = false;
                                        }
                                    }
                                }
                            }

                            if (isItemMatch) {
                                matchedRawItems.push(mapPartToCode(rawItem));
                                if (!matchedItemDetailType) matchedItemDetailType = itemDt;
                            }
                        }

                        if (matchedRawItems.length === 0) return false;

                        if (!matchedItemDetailType) matchedItemDetailType = '미지정';

                        let finalCostType = rowCostType;
                        const firstMatchedCostMatch = matchedRawItems[0].match(/^\[(.*?)\]/);
                        if (firstMatchedCostMatch) finalCostType = firstMatchedCostMatch[1];

                        let finalContent = matchedRawItems.join(', ');

                        return {
                            id: itemObj.id,
                            date: itemDate,
                            siteGroup: siteGroup,
                            site: site,
                            building: equipBuilding,
                            equipRaw: equip,
                            equipName: displayEquipName,
                            modelName: displayEquipName,
                            serial: serialNo,
                            custName: custEquipName,
                            type: itemType,
                            detailType: dt3 && dt3 !== '미지정' ? `${dt1} > ${dt2} > ${dt3}` : (dt2 && dt2 !== '미지정' ? `${dt1} > ${dt2}` : dt1),
                            detailType3: dt3,
                            content: finalContent,
                            worker: workerText,
                            md: itemObj.md || '0',
                            costType: finalCostType,
                            itemDetailType: matchedItemDetailType,
                            status: isLog ? '완료' : '예정',
                            memo: buildSortMemoText(itemObj), // [수정] 내용 + 증상/원인/조치사항 (줄바꿈 형식)
                            originalLogId: itemObj.originalLogId || null
                        };
                    } catch (e) {
                        console.error('checkItemMatch Error:', e);
                        return false;
                    }
                };

                // 1. Logs (완료된 유지관리 이력 추출)
                if (detailData.logs) {
                    detailData.logs.forEach(log => {
                        const res = checkItemMatch(log, true);
                        if (res) results.push(res);
                    });
                }

                // [수정] SORT 검색 결과에는 '완료'된 작업만 표시되도록 예정 작업(Maint) 추출 부분 제외
                // // 2. Maint (캘린더 예정 작업 추출)
                // if (detailData.maint) {
                //     detailData.maint.forEach(m => {
                //         // 중복 체크 (해당 일자에 이미 로그로 완료 처리된 항목은 예정에서 제외)
                //         const isDone = detailData.logs && detailData.logs.some(l => l.date === m.scheduledDate && (l.content || '').includes(m.content || ''));
                //         if (isDone) return;
                // 
                //         const res = checkItemMatch(m, false);
                //         if (res) results.push(res);
                //     });
                // }
            });
        }
    });

    // [추가] 장비, 날짜, 상태, 구분, 세부구분이 동일한 작업 물품 항목들을 하나의 행(Row)으로 병합
    const groupedResultsMap = new Map();
    results.forEach(item => {
        const groupKey = (item.type === '비정기')
            ? `${item.site}_${item.equipRaw}_${item.date}_${item.status}_${item.type}_${item.detailType}_${item.id}`
            : `${item.site}_${item.equipRaw}_${item.date}_${item.status}_${item.type}_${item.detailType}`;

        if (!groupedResultsMap.has(groupKey)) {
            groupedResultsMap.set(groupKey, { ...item });
        } else {
            const existing = groupedResultsMap.get(groupKey);

            // 내용(물품) 병합
            const existingContents = window.splitSafetyContent(existing.content);
            const newContents = window.splitSafetyContent(item.content);

            const getCleanItemName = (str) => {
                if (!str) return '';
                let s = str.replace(/^\[[^\]]+\]\s*/, '').trim();
                if (s.includes(' - ')) {
                    s = s.split(' - ').slice(1).join(' - ').trim();
                }
                const sm = s.match(/\s*\[(.*?)\]$/);
                if (sm) s = s.replace(sm[0], '').trim();
                return s;
            };

            newContents.forEach(c => {
                const cleanC = getCleanItemName(c);
                const isAlreadyIncluded = existingContents.some(ec => {
                    if (ec === c) return true;
                    const cleanEc = getCleanItemName(ec);
                    if (cleanEc && cleanC && cleanEc === cleanC) return true;
                    return false;
                });
                if (!isAlreadyIncluded) existingContents.push(c);
            });

            // 유효 물품이 있는 경우 '내용 없음', '장비 점검' 등은 제거하고, 유효 물품이 없으면 단일 '내용 없음' 유지
            const validContents = existingContents.filter(c => {
                const pure = c.replace(/^\[[^\]]+\]\s*/, '').trim();
                return pure && pure !== '내용 없음' && pure !== '장비 점검' && pure !== '-';
            });
            if (validContents.length > 0) {
                existing.content = validContents.join(', ');
            } else {
                existing.content = '내용 없음';
            }

            // 작업자 병합
            const existingWorkers = existing.worker ? existing.worker.split(',').map(s => s.trim()).filter(Boolean) : [];
            const newWorkers = item.worker ? item.worker.split(',').map(s => s.trim()).filter(Boolean) : [];
            newWorkers.forEach(w => {
                if (!existingWorkers.includes(w)) existingWorkers.push(w);
            });
            existing.worker = existingWorkers.join(', ');

            // 공수 병합 (가장 큰 값 기준 적용)
            const md1 = parseFloat(existing.md) || 0;
            const md2 = parseFloat(item.md) || 0;
            existing.md = Math.max(md1, md2).toString();

            // 비용 처리 병합
            if (item.costType && item.costType !== existing.costType) {
                // 내용이 없는 작업('내용 없음')의 경우 다중 비용처리가 공존할 수 없으므로 쉼표로 합치지 않고 단일 비용처리(유상 우선) 적용
                if (existing.content === '내용 없음') {
                    if (item.costType === '유상' || existing.costType !== '유상') {
                        existing.costType = item.costType === '유상' ? '유상' : existing.costType;
                    }
                } else {
                    const existingCosts = existing.costType.split(',').map(s => s.trim());
                    if (!existingCosts.includes(item.costType)) {
                        existingCosts.push(item.costType);
                        existing.costType = existingCosts.join(', ');
                    }
                }
            }
        }
    });
    results = Array.from(groupedResultsMap.values());

    // 날짜 내림차순 정렬, 동일 날짜일 경우 예정(미완료) 먼저 
    results.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateB !== dateA) return dateB.localeCompare(dateA);
        const statusA = a.status || '';
        const statusB = b.status || '';
        return statusA.localeCompare(statusB);
    });

    renderSortList(results);
    renderSortChart(results);

    // CSV 내보내기 버튼 이벤트는 renderSortListTableOnly에서 필터링된 배열로 다시 연결됩니다.
}

/* ==========================================================================
   5. UI 렌더링 (UI Rendering)
   ========================================================================== */
// [5.1] 검색 결과 리스트 렌더링 준비 (결과 내 텍스트 검색창 생성 및 내보내기 버튼 제어)
function renderSortList(results) {
    window.currentSortResults = results;

    // [추가] SORT 검색 결과 기반 Report 출력 버튼 활성화/비활성화
    const reportBtn = document.getElementById('btn-sort-report');
    if (reportBtn) {
        if (results && results.length > 0) {
            reportBtn.style.display = 'block';
            reportBtn.disabled = false;
        } else {
            reportBtn.style.display = 'none';
            reportBtn.disabled = true;
        }
    }

    const countBadge = document.getElementById('sort-result-count');

    // [추가] 결과 내 검색창 동적 생성
    if (countBadge) {
        let headerContainer = countBadge.closest('.card-header') || countBadge.parentElement;
        if (headerContainer && !document.getElementById('sort-inner-search-container')) {
            let searchContainer = document.createElement('div');
            searchContainer.id = 'sort-inner-search-container';
            searchContainer.className = 'sort-inner-search-container';
            searchContainer.style.display = 'flex';
            searchContainer.style.alignItems = 'center';
            searchContainer.style.gap = '8px';

            let input = document.createElement('input');
            input.type = 'text';
            input.id = 'sort-inner-search';
            input.className = 'input-dark';
            input.placeholder = '결과 내 텍스트 검색...';
            input.style.flex = '1';
            input.style.minWidth = '0';

            input.addEventListener('input', () => {
                renderSortListTableOnly();
            });

            // 결과 내 검색용 CSV 다운로드 버튼 동적 생성
            let innerExportBtn = document.createElement('button');
            innerExportBtn.type = 'button';
            innerExportBtn.id = 'btn-sort-export-inner';
            innerExportBtn.className = 'btn-green';
            innerExportBtn.textContent = '작업이력 다운로드';
            innerExportBtn.style.padding = '4px 8px';
            innerExportBtn.style.fontSize = '11px';
            innerExportBtn.style.margin = '0';
            innerExportBtn.style.width = 'auto';
            innerExportBtn.style.height = 'auto';
            innerExportBtn.style.minWidth = '0';
            innerExportBtn.style.whiteSpace = 'nowrap';
            innerExportBtn.style.flexShrink = '0';

            searchContainer.appendChild(input);
            searchContainer.appendChild(innerExportBtn);
            headerContainer.appendChild(searchContainer);
        }
    }

    // [수정] 권한에 따른 CSV 내보내기 버튼 제어 (관리자 이상만)
    const exportBtn = document.getElementById('btn-sort-export');
    const innerExportBtn = document.getElementById('btn-sort-export-inner');
    const userRole = sessionStorage.getItem('userRole');
    const showExport = results.length > 0 && (userRole === 'admin' || userRole === 'superadmin');

    if (exportBtn) {
        exportBtn.style.display = showExport ? 'inline-block' : 'none';
    }
    if (innerExportBtn) {
        innerExportBtn.style.display = showExport ? 'inline-block' : 'none';
    }

    // [추가] 메인 검색(Search) 시 내부 검색창 초기화
    const innerSearch = document.getElementById('sort-inner-search');
    if (innerSearch) innerSearch.value = '';

    renderSortListTableOnly();
}

// [5.2] 검색 결과 테이블 실제 렌더링 (행 Row 생성 및 데이터 매핑)
function renderSortListTableOnly() {
    const tbody = document.getElementById('sort-result-tbody');
    const countBadge = document.getElementById('sort-result-count');
    const innerSearch = document.getElementById('sort-inner-search');
    const keyword = innerSearch ? innerSearch.value.trim().toLowerCase() : '';

    let results = window.currentSortResults || [];

    // [추가] 차트 범례 라벨 클릭 시 해당 사업장 데이터만 테이블에 필터링
    if (window.chartSelectedSiteFilter) {
        results = results.filter(row =>
            row.site === window.chartSelectedSiteFilter ||
            row.siteGroup === window.chartSelectedSiteFilter
        );
    }

    if (keyword) {
        const keywords = keyword.split(/\s+/);
        results = results.filter(row => {
            const text = `${row.date} ${row.siteGroup} ${row.site} ${row.modelName} ${row.equipName} ${row.serial} ${row.custName} ${row.type} ${row.detailType} ${row.content} ${row.costType} ${row.worker} ${row.md} ${row.status} ${row.memo}`.toLowerCase();
            return keywords.every(kw => text.includes(kw));
        });
    }

    if (countBadge) countBadge.textContent = results.length;

    // CSV 내보내기 대상 업데이트
    const exportBtn = document.getElementById('btn-sort-export');
    const innerExportBtn = document.getElementById('btn-sort-export-inner');
    if (exportBtn) exportBtn.onclick = () => exportSortResultsToCSV(results);
    if (innerExportBtn) innerExportBtn.onclick = () => exportSortResultsToCSV(results);

    if (!tbody) return;
    tbody.innerHTML = '';


    if (results.length === 0) {
        tbody.innerHTML = '<tr><td colspan="13" class="list-empty-msg sort-empty-row">검색된 결과가 없습니다.</td></tr>';
        return;
    }

    results.forEach(row => {
        const tr = document.createElement('tr');
        tr.className = 'sort-result-row';

        // [요청] 장비명 표시를 모델명(약어), 시리얼, 고객사장비명 순으로 3줄로 변경
        let subInfo = '';
        if (row.custName) {
            subInfo = `<div class="equip-sub-info">[${escapeHtml(row.custName)}]</div>`;
        } else if (row.serial) {
            subInfo = `<div class="equip-sub-info">[${escapeHtml(row.serial)}]</div>`;
        }
        let equipDisplayHtml = `<div>${escapeHtml(row.equipName)}</div>${subInfo}`;

        let detail1 = '';
        let detail2 = '';
        let detail3 = '';
        if (row.detailType && row.detailType.includes(' > ')) {
            const parts = row.detailType.split(' > ');
            detail1 = parts[0].trim();
            detail2 = parts[1] ? parts[1].trim() : '-';
            detail3 = parts[2] ? parts[2].trim() : '-';
        } else {
            detail1 = row.detailType || '';
            detail2 = '-';
            detail3 = '-';
        }
        if (row.detailType3 && row.detailType3 !== '미지정') {
            detail3 = row.detailType3;
        } else if (row.detailType3 === '미지정' && (detail3 === '' || detail3 === '-')) {
            detail3 = '미지정';
        }

        // [요청] 작업내용과 작업 상세 내용 통합 및 비정기 세부구분 3 분리 처리
        const rawContent = row.content || '';
        const itemsList = window.splitSafetyContent(rawContent);
        const adminItems = JSON.parse(localStorage.getItem('admin_items')) || [];

        let workContentList = [];

        itemsList.forEach(item => {
            let cleanItem = item.replace(/^\[[^\]]+\]\s*/g, '').trim();
            let costTag = '';
            const costMatch = item.match(/^\[([^\]]+)\]/);
            if (costMatch) costTag = `[${costMatch[1]}] `;

            // [요청 반영] cleanItem이 '내용 없음' 또는 '장비 점검'인 경우 비용처리 라벨을 절대 붙이지 않음
            if (cleanItem === '내용 없음' || cleanItem === '장비 점검' || cleanItem === '-') {
                costTag = '';
            }

            let kwLabel = '';
            let purePart = cleanItem;

            if (cleanItem.includes(' - ')) {
                const parts = cleanItem.split(' - ');
                kwLabel = parts[0].trim();
                purePart = parts.slice(1).join(' - ').trim();
            } else {
                const defaultKeywords = ["현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상", "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"];
                if (defaultKeywords.includes(cleanItem)) {
                    kwLabel = cleanItem;
                    purePart = '';
                }
            }

            if (row.type === '비정기' && kwLabel && (detail3 === '-' || !detail3 || detail3 === '미지정')) {
                detail3 = kwLabel;
            }

            let displayPart = purePart;
            if (purePart) {
                if (purePart === '내용 없음' || purePart === '장비 점검' || purePart === '-') {
                    costTag = '';
                    displayPart = purePart;
                } else {
                    let specStr = '';
                    const specMatch = purePart.match(/\s*\[(.*?)\]$/);
                    if (specMatch) {
                        specStr = specMatch[0];
                        purePart = purePart.replace(specMatch[0], '').trim();
                    }

                    const matchItem = adminItems.find(ai => (ai.part || '').trim().toLowerCase() === purePart.toLowerCase() || (ai.code || '').trim().toLowerCase() === purePart.toLowerCase());
                    if (matchItem && matchItem.code) {
                        displayPart = `${matchItem.code}${specStr}`;
                    } else {
                        displayPart = `${purePart}${specStr}`;
                    }
                }
            }

            let finalWorkItem = displayPart ? `${costTag}${displayPart}`.trim() : (kwLabel && row.type !== '비정기' ? `${costTag}${kwLabel}` : '');
            if (finalWorkItem && finalWorkItem !== '-') {
                if (!workContentList.includes(finalWorkItem)) {
                    workContentList.push(finalWorkItem);
                }
            }
        });

        // [추가] 유효한 부품이 포함되어 있다면 '내용 없음'은 리스트에서 제거, 모두 비어있으면 단일 '내용 없음'
        const nonNoContentList = workContentList.filter(w => w !== '내용 없음' && w !== '장비 점검' && w !== '-');
        if (nonNoContentList.length > 0) {
            workContentList = nonNoContentList;
        } else if (workContentList.length === 0) {
            workContentList.push('내용 없음');
        } else {
            workContentList = ['내용 없음'];
        }

        // [추가] 직업내용이 '내용 없음'인 경우 비용처리에 쉼표로 다중 비용처리가 되어 있다면 단일 비용처리로 정제
        if (workContentList.length === 1 && workContentList[0] === '내용 없음' && row.costType && row.costType.includes(',')) {
            row.costType = row.costType.includes('유상') ? '유상' : row.costType.split(',')[0].trim();
        }

        // HTML 태그 렌더링용 (품목 1개당 1줄씩 표시)
        const workContentDisplayHtml = workContentList.map(w => `<div style="line-height: 1.4; padding: 2px 0;">${escapeHtml(w)}</div>`).join('');

        const badgeClass = row.type ? row.type.replace(/\s/g, '') : 'default';
        const statusClass = row.status === '완료' ? 'status-complete' : 'status-pending';

        let siteDisplayHtml = `<div class="site-group-text">${escapeHtml(row.siteGroup)}</div><div class="site-name">${escapeHtml(row.site)}</div>`;

        const handleSortRowClick = () => {
            const targetId = row.id || row.content;
            const isCompleted = (row.status === '완료');
            if (typeof window.openEventDetailModal === 'function') {
                window.openEventDetailModal(row.site, row.equipRaw, targetId, isCompleted);
            } else if (typeof openEventDetailModal === 'function') {
                openEventDetailModal(row.site, row.equipRaw, targetId, isCompleted);
            }
        };

        // 작업자 포맷 헬퍼 함수
        const getFormattedWorker = (workerStr) => {
            if (!workerStr) return '-';
            const workers = workerStr.split(/[,\s]+/).map(w => w.trim()).filter(Boolean);
            if (workers.length === 0) return '-';
            if (workers.length === 1) return workers[0];
            return `${workers[0]}외 ${workers.length - 1}명`;
        };

        const rowTpl = typeof getTemplateContent === 'function' ? getTemplateContent('sort-table-row-template') : null;
        if (rowTpl) {
            const clone = rowTpl.firstElementChild.cloneNode(true);
            clone.querySelector('.col-date').textContent = row.date;
            clone.querySelector('.col-site').innerHTML = siteDisplayHtml;
            clone.querySelector('.col-equip').innerHTML = equipDisplayHtml;
            clone.querySelector('.col-type').innerHTML = `<span class="badge ${badgeClass} sort-badge">${escapeHtml(row.type)}</span>`;
            clone.querySelector('.col-detail1').textContent = detail1;
            clone.querySelector('.col-detail2').textContent = detail2;
            if (clone.querySelector('.col-detail3')) clone.querySelector('.col-detail3').textContent = detail3;
            clone.querySelector('.col-content').innerHTML = workContentDisplayHtml;
            clone.querySelector('.col-cost').textContent = row.costType;
            const workerTd = clone.querySelector('.col-worker');
            workerTd.title = row.worker;
            workerTd.textContent = getFormattedWorker(row.worker);
            clone.querySelector('.col-md').textContent = row.md;

            clone.onclick = handleSortRowClick;
            tbody.appendChild(clone);
        } else {
            tr.innerHTML = `
                <td>${row.date}</td>
                <td>${siteDisplayHtml}</td>
                <td class="text-left pl-10">${equipDisplayHtml}</td>
                <td><span class="badge ${badgeClass} sort-badge">${escapeHtml(row.type)}</span></td>
                <td class="text-left pl-10">${escapeHtml(detail1)}</td>
                <td class="text-left pl-10">${escapeHtml(detail2)}</td>
                <td class="text-left pl-10">${escapeHtml(detail3)}</td>
                <td class="text-left pl-10">${workContentDisplayHtml}</td>
                <td>${escapeHtml(row.costType)}</td>
                <td title="${escapeHtml(row.worker)}">${escapeHtml(getFormattedWorker(row.worker))}</td>
                <td>${escapeHtml(row.md)}</td>
            `;
            tr.onclick = handleSortRowClick;
            tbody.appendChild(tr);
        }
    });
}


// [5.3] 검색 결과 통계 데이터 집계 및 하단 막대 차트 렌더링
function renderSortChart(results) {
    const container = document.getElementById('sort-chart-container');
    const yAxisContainer = document.getElementById('sort-y-axis');
    const partLegend = document.getElementById('sort-part-legend');
    const solContainer = document.getElementById('sort-solution-chart-container');
    const solYAxis = document.getElementById('sort-solution-y-axis');
    const solLegend = document.getElementById('sort-solution-legend');
    const typeContainer = document.getElementById('sort-type-chart-container');
    const typeYAxis = document.getElementById('sort-type-y-axis');
    const typeLegend = document.getElementById('sort-type-legend');

    const detailTypeContainer = document.getElementById('sort-detail-type-chart-container');
    const detailTypeYAxis = document.getElementById('sort-detail-type-y-axis');
    const detailTypeLegend = document.getElementById('sort-detail-type-legend');

    const detailType2Container = document.getElementById('sort-detail-type2-chart-container');
    const detailType2YAxis = document.getElementById('sort-detail-type2-y-axis');
    const detailType2Legend = document.getElementById('sort-detail-type2-legend');

    const irregularContainer = document.getElementById('sort-irregular-chart-container');
    const irregularYAxis = document.getElementById('sort-irregular-y-axis');
    const irregularLegend = document.getElementById('sort-irregular-legend');

    const custResponseContainer = document.getElementById('sort-cust-response-chart-container');
    const custResponseYAxis = document.getElementById('sort-cust-response-y-axis');
    const custResponseLegend = document.getElementById('sort-cust-response-legend');

    const equipModelContainer = document.getElementById('sort-equip-model-chart-container');
    const equipModelYAxis = document.getElementById('sort-equip-model-y-axis');
    const equipModelLegend = document.getElementById('sort-equip-model-legend');

    // [추가] 월별 통계
    const monthlyTypeContainer = document.getElementById('sort-monthly-type-chart-container');
    const monthlyTypeYAxis = document.getElementById('sort-monthly-type-y-axis');
    const monthlyTypeLegend = document.getElementById('sort-monthly-type-legend');
    const monthlySiteFilterEl = document.getElementById('sort-monthly-site-filter');

    if (!container) return;

    [monthlyTypeContainer, monthlyTypeYAxis, monthlyTypeLegend, monthlySiteFilterEl]
        .forEach(el => { if (el) el.innerHTML = ''; });

    const itemDetailTypeFilters = getMultiValues('sort-item-detail-type-select');
    const isItemDetailTypeAll = isAllSelected('sort-item-detail-type-select', itemDetailTypeFilters);

    container.innerHTML = '';
    if (yAxisContainer) yAxisContainer.innerHTML = '';
    if (partLegend) partLegend.innerHTML = '';
    if (solContainer) solContainer.innerHTML = '';
    if (solYAxis) solYAxis.innerHTML = '';
    if (solLegend) solLegend.innerHTML = '';
    if (typeContainer) typeContainer.innerHTML = '';
    if (typeYAxis) typeYAxis.innerHTML = '';
    if (typeLegend) typeLegend.innerHTML = '';
    if (detailTypeContainer) detailTypeContainer.innerHTML = '';
    if (detailTypeYAxis) detailTypeYAxis.innerHTML = '';
    if (detailTypeLegend) detailTypeLegend.innerHTML = '';
    if (detailType2Container) detailType2Container.innerHTML = '';
    if (detailType2YAxis) detailType2YAxis.innerHTML = '';
    if (detailType2Legend) detailType2Legend.innerHTML = '';
    if (irregularContainer) irregularContainer.innerHTML = '';
    if (irregularYAxis) irregularYAxis.innerHTML = '';
    if (irregularLegend) irregularLegend.innerHTML = '';
    if (custResponseContainer) custResponseContainer.innerHTML = '';
    if (custResponseYAxis) custResponseYAxis.innerHTML = '';
    if (custResponseLegend) custResponseLegend.innerHTML = '';
    if (equipModelContainer) equipModelContainer.innerHTML = '';
    if (equipModelYAxis) equipModelYAxis.innerHTML = '';
    if (equipModelLegend) equipModelLegend.innerHTML = '';

    if (results.length === 0) {
        container.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (solContainer) solContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (typeContainer) typeContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (detailTypeContainer) detailTypeContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (detailType2Container) detailType2Container.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (irregularContainer) irregularContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (custResponseContainer) custResponseContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (equipModelContainer) equipModelContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        if (monthlyTypeContainer) monthlyTypeContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">검색된 결과가 없습니다.</div>';
        ['sort-monthly-detail-wrapper', 'sort-monthly-detail2-wrapper', 'sort-monthly-detail3-wrapper'].forEach(id => {
            const w = document.getElementById(id);
            if (w) w.style.display = 'none';
        });
        return;
    }

    const partSiteCounts = {};
    const solSiteCounts = {};
    const typeSiteCounts = {
        '정기': {},
        '비정기': {},
        '고객대응': {},
        '용액제조': {},
        '온라인점검': {}
    };
    const detailTypeSiteCounts = {};
    const detailType2SiteCounts = {};
    const irregularSiteCounts = {};
    const custResponseSiteCounts = {};
    const equipModelData = {};
    // [추가] 월별 통계: { 'YYYY-MM': { 사업장: { 항목: 건수 } } }
    const monthlyTypeData = {};
    const siteGroupCache = {}; // [추가] 사업장 → 사업장 구분 (월별 통계 사업장 구분 필터·사업장 비정기 그래프용)
    const getRowSiteGroup = (site) => {
        if (!(site in siteGroupCache)) {
            let g = '기타사업장';
            try {
                const meta = JSON.parse(localStorage.getItem(`site_meta_${site}`));
                if (meta && meta.group) g = meta.group;
            } catch (e) { }
            siteGroupCache[site] = g;
        }
        return siteGroupCache[site];
    };
    const monthlyDetailRows = []; // [추가] 월별 세부구분 그래프용 { month, site, type, d1, d2, d3 }
    const addMonthly = (obj, month, site, key) => {
        if (!month || !site || !key) return;
        if (!obj[month]) obj[month] = {};
        if (!obj[month][site]) obj[month][site] = {};
        obj[month][site][key] = (obj[month][site][key] || 0) + 1;
    };
    const allWorkTypes = new Set(['정기', '비정기', '고객대응', '용액제조', '온라인점검']);
    const allSites = new Set();
    const allowedCustResponseItems = ['순회 점검', '프로그램 변경 / 평가', '설비 평가', '파티클 필터 교체', '업무 협조', '설비 정상화', '단순조치', '설비 개조', 'Cal 보정', '기타'];
    const adminItems = JSON.parse(localStorage.getItem('admin_items')) || [];

    // [추가] 비정기 점검 항목 고정 리스트 (이 항목들만 차트에 표시)
    const allowedIrregularItems = [
        "현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상",
        "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"
    ];

    window.chartRenderers = []; // [추가] 글로벌 차트 렌더러 초기화

    results.forEach(row => {
        // [수정] 통계 차트에는 작업이 '완료'된 내역만 포함하도록 필터링
        if (row.status !== '완료') return;
        const rowMonth = /^\d{4}-\d{2}/.test(row.date || '') ? row.date.slice(0, 7) : '';

        // [요청 반영] 추가작업으로 분류되는 작업(originalLogId 존재)도 통계 데이터에 포함하여 그래프 생성

        if (row.content) {
            const items = window.splitSafetyContent(row.content);
            items.forEach(item => {
                let pureItem = item.replace(/\[.*?\]\s*/g, '').trim();
                if (pureItem.includes(' - ')) {
                    const parts = pureItem.split(' - ');
                    pureItem = parts.length > 1 ? parts[1].trim() : parts[0].trim();
                }
                if (pureItem) {
                    const cleanContent = pureItem.replace(/\[지연\]/g, '').trim();
                    let targetContent = cleanContent;

                    // [수정] 규격(spec) 텍스트 분리 및 제거하여 정확한 매칭 수행
                    const specMatch = targetContent.match(/ \[(.*?)\]$/);
                    if (specMatch) targetContent = targetContent.replace(specMatch[0], '');

                    const matchItem = adminItems.find(ai => ai.part === targetContent || ai.code === targetContent);
                    let itemDetailType = matchItem ? matchItem.detailType : '';
                    if (itemDetailType === '선택 안함' || itemDetailType === '') itemDetailType = '미지정';

                    // [개선] 물품 상세 구분 필터가 특정 항목(예: 용액)으로 한정되어 있다면, 해당하지 않는 파츠 등은 통계에서 제외
                    if (!isItemDetailTypeAll && itemDetailTypeFilters.length > 0) {
                        const isMatchDt = itemDetailTypeFilters.includes(itemDetailType) || (itemDetailType === '미지정' && itemDetailTypeFilters.some(f => f.includes('미지정')));
                        if (!isMatchDt) return;
                    }

                    // 물품 관리에 등록된 항목만 파츠/용액 교체 현황 차트에 표시
                    if (matchItem) {
                        const targetKey = matchItem.code || matchItem.part || targetContent; // 동일 물품 누적을 위해 코드명 우선 사용
                        if (itemDetailType === '용액') {
                            if (!solSiteCounts[targetKey]) solSiteCounts[targetKey] = {};
                            solSiteCounts[targetKey][row.site] = (solSiteCounts[targetKey][row.site] || 0) + 1;
                        } else {
                            if (!partSiteCounts[targetKey]) partSiteCounts[targetKey] = {};
                            partSiteCounts[targetKey][row.site] = (partSiteCounts[targetKey][row.site] || 0) + 1;
                        }
                    }
                }
            });
        }

        // [추가] 월별 작업 구분 (장비별 작업 현황과 같은 기준)
        addMonthly(monthlyTypeData, rowMonth, row.site, row.type || '기타');

        // 점검 구분 및 사업장별 데이터 수집
        if (row.type && row.site) {
            const targetType = row.originalLogId ? `${row.type}(추가)` : row.type;
            if (!typeSiteCounts[targetType]) typeSiteCounts[targetType] = {};
            typeSiteCounts[targetType][row.site] = (typeSiteCounts[targetType][row.site] || 0) + 1;
            allSites.add(row.site);
        }

        // 세부구분 1, 2 파싱 및 사업장별 데이터 수집
        let dt1 = row.detailType || '';
        let dt2 = '';
        if (dt1.includes(' > ')) {
            const ps = dt1.split(' > ');
            dt1 = ps[0].trim();
            dt2 = ps[1].trim();
        }
        // [추가] 월별 세부구분 (작업 구분 > 세부구분 1 > 2 > 3)
        if (rowMonth && row.site) {
            const dtParts = (row.detailType || '').split(' > ').map(x => x.trim());
            const d3 = (row.detailType3 && row.detailType3 !== '미지정') ? row.detailType3 : (dtParts[2] || '미지정');
            monthlyDetailRows.push({
                month: rowMonth, site: row.site, type: row.type || '기타',
                d1: dt1 || '미지정', d2: dt2 || '미지정', d3: d3 || '미지정'
            });
        }
        if (dt1 && row.site) {
            if (!detailTypeSiteCounts[dt1]) detailTypeSiteCounts[dt1] = {};
            detailTypeSiteCounts[dt1][row.site] = (detailTypeSiteCounts[dt1][row.site] || 0) + 1;
        }
        if (dt2 && dt2 !== '미지정' && row.site) {
            if (!detailType2SiteCounts[dt2]) detailType2SiteCounts[dt2] = {};
            detailType2SiteCounts[dt2][row.site] = (detailType2SiteCounts[dt2][row.site] || 0) + 1;
        }

        // 비정기 점검 항목(세부구분 3) 파싱 및 사업장별 데이터 수집
        if (row.type === '비정기') {
            let targetIrregular = '';

            if (row.detailType3 && row.detailType3 !== '미지정') {
                targetIrregular = row.detailType3;
            } else {
                const parts = (row.detailType || '').split(' > ').map(p => p.trim());
                if (parts.length >= 3 && parts[2] !== '미지정') {
                    targetIrregular = parts[2];
                } else if (row.content) {
                    const items = window.splitSafetyContent(row.content);
                    for (const item of items) {
                        let pureItem = item.replace(/\[.*?\]\s*/g, '').trim();
                        if (pureItem.includes(' - ')) {
                            pureItem = pureItem.split(' - ')[0].trim();
                        }
                        if (pureItem && allowedIrregularItems.includes(pureItem)) {
                            targetIrregular = pureItem;
                            break;
                        }
                    }
                }
            }

            if (targetIrregular && allowedIrregularItems.includes(targetIrregular) && row.site) {
                if (!irregularSiteCounts[targetIrregular]) irregularSiteCounts[targetIrregular] = {};
                irregularSiteCounts[targetIrregular][row.site] = (irregularSiteCounts[targetIrregular][row.site] || 0) + 1;
            }
        }
        if (row.type === '고객대응') {
            let custDetailType = row.detailType || '';
            if (custDetailType.includes(' > ')) {
                custDetailType = custDetailType.split(' > ')[0].trim();
            }
            const cleanCustDetail = custDetailType.replace(/\s+/g, '').toLowerCase();
            const matchedItem = allowedCustResponseItems.find(item => item.replace(/\s+/g, '').toLowerCase() === cleanCustDetail);
            if (matchedItem && row.site) {
                if (!custResponseSiteCounts[matchedItem]) custResponseSiteCounts[matchedItem] = {};
                custResponseSiteCounts[matchedItem][row.site] = (custResponseSiteCounts[matchedItem][row.site] || 0) + 1;
            }
        }

        // [추가] 장비 모델별 작업구분 및 사업장별 데이터 수집
        let equipModel = row.modelName || row.equipName || '';
        if (!equipModel && row.equipRaw) {
            equipModel = row.equipRaw.split('::')[0];
        }
        if (!equipModel) equipModel = '기타';
        const workType = row.type || '기타';
        if (equipModel && row.site) {
            if (!equipModelData[equipModel]) equipModelData[equipModel] = {};
            if (!equipModelData[equipModel][row.site]) equipModelData[equipModel][row.site] = {};
            equipModelData[equipModel][row.site][workType] = (equipModelData[equipModel][row.site][workType] || 0) + 1;
            allWorkTypes.add(workType);
        }
    });

    // 사업장별 그룹 차트를 그리는 공통 헬퍼 함수
    const drawGroupedChart = (dataObj, targetContainer, targetYAxis, targetLegend, allSitesArray) => {
        if (!targetContainer || !targetYAxis) return;

        let isGrouped = true; // [추가] 그룹화 상태 변수

        // [추가] 카드 제목 클릭 시 그룹/개별 보기 전환 이벤트 등록
        const card = targetContainer.closest('.sort-half-chart, .sort-full-chart');
        let titleEl = null;
        let exportBtn = null;

        if (card) {
            titleEl = card.querySelector('h3, .card-title, .status-group-title') || card.firstElementChild;
            if (titleEl) {
                // [개선] 검색이나 필터 적용 시 차트가 새로 그려지면서 발생하던 이전 이벤트 리스너(클로저) 꼬임 현상 해결
                const newTitleEl = titleEl.cloneNode(true);
                titleEl.parentNode.replaceChild(newTitleEl, titleEl);
                titleEl = newTitleEl;

                titleEl.dataset.clickBound = 'true';
                titleEl.style.cursor = 'pointer';
                titleEl.title = '클릭 시 그룹/개별 보기 전환';

                // [추가] 제목 영역을 flex로 만들고 CSV 추출 버튼 삽입
                titleEl.style.display = 'flex';
                titleEl.style.justifyContent = 'space-between';
                titleEl.style.alignItems = 'center';

                exportBtn = titleEl.querySelector('.btn-export-chart-csv');
                if (!exportBtn) {
                    exportBtn = document.createElement('button');
                    exportBtn.className = 'btn-export-chart-csv';
                    exportBtn.innerHTML = '⬇️ CSV';
                    exportBtn.title = '차트 데이터 CSV 추출';
                    exportBtn.style.cssText = 'padding: 2px 6px; font-size: 11px; cursor: pointer; border-radius: 4px; border: 1px solid var(--c-border); background: transparent; color: var(--c-text-muted); margin-left: auto;';
                    titleEl.appendChild(exportBtn);
                }

                titleEl.addEventListener('click', () => {
                    isGrouped = !isGrouped;
                    window.chartSelectedSiteFilter = null; // [추가] 뷰 전환 시 전역 필터 해제
                    if (window.chartRenderers) window.chartRenderers.forEach(fn => fn()); // [개선] 모든 차트 동기화
                    if (typeof renderSortListTableOnly === 'function') renderSortListTableOnly();
                });
            }
        }

        const getSiteGroupName = (s) => {
            try {
                const meta = JSON.parse(localStorage.getItem(`site_meta_${s}`));
                if (meta && meta.group) return meta.group;
            } catch (e) { }
            return '기타사업장';
        };

        const isMatch = (siteOrGroup) => {
            const filter = window.chartSelectedSiteFilter;
            if (!filter) return true;
            if (filter === siteOrGroup) return true;
            if (isGrouped) {
                return getSiteGroupName(filter) === siteOrGroup;
            } else {
                return getSiteGroupName(siteOrGroup) === filter;
            }
        };

        const renderInner = () => {
            // [개선] 메인 필터(sort menu)의 사업장 필터가 차트의 그룹/개별 보기 상태에 관계없이 항상 유지되도록 데이터 소스를 명시적으로 재필터링
            // allSitesArray는 performSortSearch에서 이미 필터링된 results에서 생성되었으므로 신뢰할 수 있는 필터 기준임.
            const filteredDataObj = {};
            Object.keys(dataObj).forEach(category => {
                filteredDataObj[category] = {};
                Object.keys(dataObj[category]).forEach(site => {
                    if (allSitesArray.includes(site)) {
                        filteredDataObj[category][site] = dataObj[category][site];
                    }
                });
            });

            let currentDataObj = filteredDataObj;
            let currentSitesArray = allSitesArray;

            // [추가] 그룹화 로직 적용
            if (isGrouped) {
                const groupedDataObj = {};
                const groupedSitesSet = new Set();

                Object.keys(dataObj).forEach(category => {
                    groupedDataObj[category] = {};
                    Object.keys(dataObj[category]).forEach(site => {
                        let groupName = getSiteGroupName(site);
                        groupedSitesSet.add(groupName);
                        groupedDataObj[category][groupName] = (groupedDataObj[category][groupName] || 0) + dataObj[category][site];
                    });
                });

                currentDataObj = groupedDataObj;
                const order = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
                currentSitesArray = order.filter(name => groupedSitesSet.has(name));
                Array.from(groupedSitesSet).forEach(name => {
                    if (!order.includes(name)) currentSitesArray.push(name);
                });
            }

            let maxCount = 0;
            const activeSitesInChart = new Set();
            Object.values(currentDataObj).forEach(siteObj => {
                Object.entries(siteObj).forEach(([site, val]) => {
                    if (val > 0) activeSitesInChart.add(site);
                    if (!isMatch(site)) return;
                    if (val > maxCount) maxCount = val;
                });
            });

            if (maxCount === 0) {
                targetContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">표시할 데이터가 없습니다.</div>';
                if (targetLegend) targetLegend.innerHTML = ''; // 범례도 비움
                if (targetYAxis) targetYAxis.innerHTML = ''; // Y축도 비움
                return;
            }

            let yAxisMax = 10;
            if (maxCount > 10) yAxisMax = Math.ceil(maxCount / 5) * 5;

            if (targetYAxis) {
                targetYAxis.innerHTML = ''; // Y축 비우기
                for (let i = 0; i <= 5; i++) {
                    const val = Math.round((yAxisMax / 5) * i);
                    const div = document.createElement('div');
                    div.textContent = val;
                    targetYAxis.appendChild(div);
                }
            }

            const siteColors = ['#1f6feb', '#3fb950', '#d29922', '#8957e5', '#da3633', '#f0883e', '#0078d4', '#8b949e'];
            const siteColorMap = {};

            // [추가] 그룹화 시 지정된 고유 색상 적용
            if (isGrouped) {
                currentSitesArray.forEach(site => {
                    let color = '#8957e5';
                    if (site === 'SEC') color = '#034EA2';
                    else if (site === 'SKH 이천') color = '#eb371f';
                    else if (site === 'SKH 청주') color = '#F37021';
                    else if (site === 'SCS 서안') color = '#0096D6';
                    else if (site === 'SKH 우시') color = '#d29922';
                    else if (site === '기타 해외') color = '#00a8a8';
                    else if (site === '개발') color = '#db61a2';
                    else if (site === '기타') color = '#1b7c83';

                    siteColorMap[site] = color;
                });
            } else {
                currentSitesArray.forEach((site, idx) => {
                    siteColorMap[site] = siteColors[idx % siteColors.length];
                });
            }

            if (targetLegend) targetLegend.innerHTML = '';
            currentSitesArray.forEach((site) => {
                if (targetLegend && activeSitesInChart.has(site)) {
                    const isFaded = !isMatch(site);
                    const legDiv = document.createElement('div');
                    legDiv.className = 'legend-item';
                    if (isFaded) legDiv.classList.add('faded');
                    legDiv.innerHTML = `<div class="legend-color-box" style="background:${siteColorMap[site]};"></div><span title="${escapeHtml(site)}">${escapeHtml(site)}</span>`;
                    legDiv.onclick = () => {
                        if (window.chartSelectedSiteFilter === site) {
                            window.chartSelectedSiteFilter = null; // 토글 해제 (전체 보기)
                        } else {
                            window.chartSelectedSiteFilter = site; // [추가] 테이블 필터 적용
                        }
                        if (window.chartRenderers) window.chartRenderers.forEach(fn => fn()); // [개선] 모든 차트 시각적 동기화
                        if (typeof renderSortListTableOnly === 'function') renderSortListTableOnly(); // [추가] 결과 리스트 테이블도 함께 필터링 연동
                    };
                    targetLegend.appendChild(legDiv);
                }
            });

            // [수정] 수량/건수가 많은 항목부터 내림차순으로 정렬
            const sortedCategories = Object.keys(currentDataObj).map(category => {
                let currentTotal = 0;
                currentSitesArray.forEach(site => {
                    if (!isMatch(site)) return;
                    currentTotal += (currentDataObj[category][site] || 0);
                });
                return { category, total: currentTotal };
            }).sort((a, b) => {
                if (b.total !== a.total) return b.total - a.total; // 1차 정렬: 수량 많은 순
                return (a.category || '').localeCompare(b.category || ''); // 2차 정렬: 수량이 같으면 가나다순 (Null 에러 방어)
            }).map(item => item.category);

            // [추가] 추출 버튼 클릭 이벤트 업데이트 (렌더링 시 최신 데이터/필터 반영)
            if (exportBtn && titleEl) {
                exportBtn.onclick = (e) => {
                    e.stopPropagation(); // 그룹/개별 보기 전환 방지

                    let csvContent = '\uFEFF'; // 한글 깨짐 방지 BOM
                    const sites = currentSitesArray.filter(site => isMatch(site));
                    csvContent += `항목명,${sites.map(s => '"' + String(s).replace(/"/g, '""') + '"').join(',')}\n`;

                    sortedCategories.forEach(category => {
                        let catStr = String(category || '');
                        // [수정] 엑셀 수식 자동 변환 방지 (CSV 인젝션 방어)
                        if (/^[=+\-@\(]/.test(catStr.trim())) {
                            catStr = "'" + catStr;
                        }
                        let row = [`"${catStr.replace(/"/g, '""')}"`];
                        let hasDataInRow = false;
                        sites.forEach(site => {
                            const val = currentDataObj[category][site] || 0;
                            row.push(val);
                            if (val > 0) hasDataInRow = true;
                        });
                        if (hasDataInRow) {
                            csvContent += row.join(',') + '\n';
                        }
                    });

                    const rawTitle = titleEl.cloneNode(true);
                    const btnToRemove = rawTitle.querySelector('.btn-export-chart-csv');
                    if (btnToRemove) btnToRemove.remove();
                    const titleName = rawTitle.textContent.trim().replace(/\s+/g, '_');

                    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `SORT_통계_${titleName}_${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);

                    // [보안 감사 로그] CSV 내보내기 활동 로그 기록
                    logActionToServer('EXPORT_CSV', '정렬/통계 차트 데이터 CSV 내보내기 (' + titleName + ')');
                };
            }

            targetContainer.innerHTML = '';
            sortedCategories.forEach(category => {
                const groupDiv = document.createElement('div');
                groupDiv.className = 'sort-bar-group type-group';
                const trackDiv = document.createElement('div');
                trackDiv.className = 'bar-track';
                let totalInGroup = 0;

                // [수정] 항목(category)마다 사업장(site) 막대를 수량 내림차순으로 정렬
                const sortedSitesForCategory = [...currentSitesArray].sort((a, b) => {
                    const countA = currentDataObj[category][a] || 0;
                    const countB = currentDataObj[category][b] || 0;
                    if (countB !== countA) return countB - countA;
                    return a.localeCompare(b);
                });

                sortedSitesForCategory.forEach(site => {
                    if (!isMatch(site)) return;

                    const count = currentDataObj[category][site] || 0;
                    if (count > 0) {
                        totalInGroup++;
                        const heightPct = (count / yAxisMax) * 100;
                        const bgStyle = siteColorMap[site];
                        const barWrapper = document.createElement('div');
                        barWrapper.className = 'multi-bar-wrapper';
                        barWrapper.title = `${escapeHtml(site)}: ${count}`;
                        barWrapper.innerHTML = `<div class="bar-value">${count}</div><div class="bar" style="height: ${heightPct}%; background: ${bgStyle};"></div>`;
                        trackDiv.appendChild(barWrapper);
                    }
                });

                const labelDiv = document.createElement('div');
                labelDiv.className = 'bar-label';
                labelDiv.textContent = escapeHtml(category);
                labelDiv.title = escapeHtml(category);
                groupDiv.appendChild(trackDiv);
                groupDiv.appendChild(labelDiv);
                if (totalInGroup > 0) {
                    // 항목 내의 사업장(막대) 수에 맞추어 그룹 가로폭을 최소 가로폭으로 가변 동적 계산하여 겹침을 방지합니다.
                    const computedMinWidth = Math.max(36, totalInGroup * 20);
                    groupDiv.style.minWidth = computedMinWidth + 'px';
                    targetContainer.appendChild(groupDiv);
                }
            });
        };

        if (!window.chartRenderers) window.chartRenderers = [];
        window.chartRenderers.push(renderInner);

        renderInner();
    };


    const sitesArray = Array.from(allSites).sort();
    drawGroupedChart(partSiteCounts, container, yAxisContainer, partLegend, sitesArray);
    drawGroupedChart(solSiteCounts, solContainer, solYAxis, solLegend, sitesArray);
    drawGroupedChart(typeSiteCounts, typeContainer, typeYAxis, typeLegend, sitesArray);
    drawGroupedChart(detailTypeSiteCounts, detailTypeContainer, detailTypeYAxis, detailTypeLegend, sitesArray);
    drawGroupedChart(detailType2SiteCounts, detailType2Container, detailType2YAxis, detailType2Legend, sitesArray);
    drawGroupedChart(irregularSiteCounts, irregularContainer, irregularYAxis, irregularLegend, sitesArray);
    drawGroupedChart(custResponseSiteCounts, custResponseContainer, custResponseYAxis, custResponseLegend, sitesArray);

    // [추가] 장비별 작업 현황 차트 렌더링 헬퍼 함수 정의 및 실행
    const drawEquipModelChart = (targetContainer, targetYAxis, targetLegend) => {
        if (!targetContainer || !targetYAxis) return;

        const card = targetContainer.closest('.sort-full-chart');
        let titleEl = null;
        let exportBtn = null;

        if (card) {
            titleEl = card.querySelector('h3, .card-title, .status-group-title') || card.firstElementChild;
            if (titleEl) {
                const newTitleEl = titleEl.cloneNode(true);
                titleEl.parentNode.replaceChild(newTitleEl, titleEl);
                titleEl = newTitleEl;

                titleEl.style.display = 'flex';
                titleEl.style.justifyContent = 'space-between';
                titleEl.style.alignItems = 'center';

                exportBtn = titleEl.querySelector('.btn-export-chart-csv');
                if (!exportBtn) {
                    exportBtn = document.createElement('button');
                    exportBtn.className = 'btn-export-chart-csv';
                    exportBtn.innerHTML = '⬇️ CSV';
                    exportBtn.title = '차트 데이터 CSV 추출';
                    exportBtn.style.cssText = 'padding: 2px 6px; font-size: 11px; cursor: pointer; border-radius: 4px; border: 1px solid var(--c-border); background: transparent; color: var(--c-text-muted); margin-left: auto;';
                    titleEl.appendChild(exportBtn);
                }
            }
        }

        const getSiteGroupName = (s) => {
            try {
                const meta = JSON.parse(localStorage.getItem(`site_meta_${s}`));
                if (meta && meta.group) return meta.group;
            } catch (e) { }
            return '기타사업장';
        };

        const isMatchSite = (site) => {
            const filter = window.chartSelectedSiteFilter;
            if (!filter) return true;
            if (filter === site) return true;
            return getSiteGroupName(site) === filter;
        };

        let selectedWorkTypeFilter = null; // 범례 클릭 시 작업 구분 필터

        const workTypeOrder = ['정기', '비정기', '고객대응', '용액제조', '온라인점검'];
        Array.from(allWorkTypes).forEach(wt => {
            if (!workTypeOrder.includes(wt)) workTypeOrder.push(wt);
        });

        const workTypeColors = {
            '정기': '#238636',
            '비정기': '#eb371f',
            '고객대응': '#d29922',
            '용액제조': '#8957e5',
            '온라인점검': '#0078d4'
        };
        const fallbackColors = ['#1f6feb', '#f0883e', '#da3633', '#1b7c83', '#8b949e', '#a371f7', '#56d364'];
        const getWorkTypeColor = (wt, idx) => {
            return workTypeColors[wt] || fallbackColors[idx % fallbackColors.length];
        };

        const renderInner = () => {
            // [추가] 현재 사이트 필터에 맞는 모델별 장비 대수(고유 장비 식별자) 수집
            const deviceData = JSON.parse(localStorage.getItem('device_data')) || {};
            const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
            const modelEquipCountSet = {};

            Object.keys(deviceData).forEach(site => {
                if (!isMatchSite(site)) return;
                if (!Array.isArray(deviceData[site])) return;

                deviceData[site].forEach(equip => {
                    if (typeof equip !== 'string' || equip.startsWith('기타(ETC)')) return;
                    const parts = equip.split('::');
                    const equipName = parts[0];
                    const matchedModel = equipmentModels.find(m => m.name === equipName || m.abbr === equipName);
                    const model = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : equipName;

                    if (!modelEquipCountSet[model]) modelEquipCountSet[model] = new Set();
                    modelEquipCountSet[model].add(`${site}::${equip}`);
                });
            });

            // results에 등장하는 장비도 해당 모델의 고유 장비 Set에 누락 방지 병합
            results.forEach(row => {
                if (!isMatchSite(row.site)) return;
                const model = row.modelName || row.equipName || '기타';
                if (!modelEquipCountSet[model]) modelEquipCountSet[model] = new Set();
                const equipId = row.equipRaw ? `${row.site}::${row.equipRaw}` : `${row.site}::${row.custName || row.serial || 'unknown'}`;
                modelEquipCountSet[model].add(equipId);
            });

            // 현재 사이트 필터에 맞게 model -> workType count 집계
            const currentDataObj = {};
            const activeWorkTypesInChart = new Set();

            Object.keys(equipModelData).forEach(model => {
                currentDataObj[model] = {};
                Object.keys(equipModelData[model]).forEach(site => {
                    if (isMatchSite(site)) {
                        Object.entries(equipModelData[model][site]).forEach(([wt, count]) => {
                            currentDataObj[model][wt] = (currentDataObj[model][wt] || 0) + count;
                            if (count > 0) activeWorkTypesInChart.add(wt);
                        });
                    }
                });
            });

            // Y축 최대값 계산
            let maxCount = 0;
            Object.keys(currentDataObj).forEach(model => {
                Object.entries(currentDataObj[model]).forEach(([wt, val]) => {
                    if (selectedWorkTypeFilter && selectedWorkTypeFilter !== wt) return;
                    if (val > maxCount) maxCount = val;
                });
            });

            if (maxCount === 0) {
                targetContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">표시할 데이터가 없습니다.</div>';
                if (targetLegend) targetLegend.innerHTML = '';
                if (targetYAxis) targetYAxis.innerHTML = '';
                return;
            }

            let yAxisMax = 10;
            if (maxCount > 10) yAxisMax = Math.ceil(maxCount / 5) * 5;

            if (targetYAxis) {
                targetYAxis.innerHTML = '';
                for (let i = 0; i <= 5; i++) {
                    const val = Math.round((yAxisMax / 5) * i);
                    const div = document.createElement('div');
                    div.textContent = val;
                    targetYAxis.appendChild(div);
                }
            }

            // 범례 렌더링
            const availableWorkTypes = workTypeOrder.filter(wt => activeWorkTypesInChart.has(wt));
            if (targetLegend) {
                targetLegend.innerHTML = '';
                availableWorkTypes.forEach((wt, idx) => {
                    const isFaded = selectedWorkTypeFilter && selectedWorkTypeFilter !== wt;
                    const legDiv = document.createElement('div');
                    legDiv.className = 'legend-item';
                    if (isFaded) legDiv.classList.add('faded');
                    legDiv.innerHTML = `<div class="legend-color-box" style="background:${getWorkTypeColor(wt, idx)};"></div><span title="${escapeHtml(wt)}">${escapeHtml(wt)}</span>`;
                    legDiv.onclick = () => {
                        if (selectedWorkTypeFilter === wt) {
                            selectedWorkTypeFilter = null;
                        } else {
                            selectedWorkTypeFilter = wt;
                        }
                        renderInner();
                    };
                    targetLegend.appendChild(legDiv);
                });
            }

            // CSV 추출 이벤트 연결
            if (exportBtn && titleEl) {
                exportBtn.onclick = (e) => {
                    e.stopPropagation();

                    let csvContent = '\uFEFF'; // 한글 깨짐 방지 BOM
                    const typesForCsv = availableWorkTypes;
                    csvContent += `장비모델,장비대수,${typesForCsv.map(t => '"' + String(t).replace(/"/g, '""') + '"').join(',')},총합계\n`;

                    // 모델 정렬 (합계 많은 순)
                    const sortedModelsForCsv = Object.keys(currentDataObj).map(model => {
                        let total = 0;
                        typesForCsv.forEach(t => {
                            total += (currentDataObj[model][t] || 0);
                        });
                        return { model, total };
                    }).sort((a, b) => {
                        if (b.total !== a.total) return b.total - a.total;
                        return (a.model || '').localeCompare(b.model || '');
                    });

                    sortedModelsForCsv.forEach(({ model, total }) => {
                        if (total === 0) return;
                        const mCount = modelEquipCountSet[model] ? modelEquipCountSet[model].size : 0;
                        let row = [`"${String(model).replace(/"/g, '""')}"`, mCount];
                        typesForCsv.forEach(t => {
                            row.push(currentDataObj[model][t] || 0);
                        });
                        row.push(total);
                        csvContent += row.join(',') + '\n';
                    });

                    const rawTitle = titleEl.cloneNode(true);
                    const btnToRemove = rawTitle.querySelector('.btn-export-chart-csv');
                    if (btnToRemove) btnToRemove.remove();
                    const titleName = rawTitle.textContent.trim().replace(/\s+/g, '_');

                    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `SORT_통계_${titleName}_${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);

                    logActionToServer('EXPORT_CSV', '정렬/통계 차트 데이터 CSV 내보내기 (' + titleName + ')');
                };
            }

            // 모델별 정렬 (선택 필터 감안한 총 건수 기준 내림차순 정렬)
            const sortedModels = Object.keys(currentDataObj).map(model => {
                let currentTotal = 0;
                availableWorkTypes.forEach(wt => {
                    if (selectedWorkTypeFilter && selectedWorkTypeFilter !== wt) return;
                    currentTotal += (currentDataObj[model][wt] || 0);
                });
                return { model, total: currentTotal };
            }).sort((a, b) => {
                if (b.total !== a.total) return b.total - a.total;
                return (a.model || '').localeCompare(b.model || '');
            }).map(item => item.model);

            targetContainer.innerHTML = '';
            sortedModels.forEach(model => {
                const groupDiv = document.createElement('div');
                groupDiv.className = 'sort-bar-group type-group';
                const trackDiv = document.createElement('div');
                trackDiv.className = 'bar-track';
                let totalInGroup = 0;

                // [변경] 장비마다 건수가 많은 막대부터 표시 (같으면 범례 순서, 색은 범례 기준 유지)
                const workTypesByCount = availableWorkTypes.map((wt, idx) => ({ wt, idx }))
                    .sort((a, b) => ((currentDataObj[model][b.wt] || 0) - (currentDataObj[model][a.wt] || 0)) || (a.idx - b.idx));
                workTypesByCount.forEach(({ wt, idx }) => {
                    if (selectedWorkTypeFilter && selectedWorkTypeFilter !== wt) return;
                    const count = currentDataObj[model][wt] || 0;
                    if (count > 0) {
                        totalInGroup++;
                        const heightPct = (count / yAxisMax) * 100;
                        const bgStyle = getWorkTypeColor(wt, idx);
                        const barWrapper = document.createElement('div');
                        barWrapper.className = 'multi-bar-wrapper';
                        barWrapper.title = `${escapeHtml(model)} - ${escapeHtml(wt)}: ${count}건\n(클릭 시 세부구분별 분석 보기)`;
                        barWrapper.style.cursor = 'pointer';
                        barWrapper.innerHTML = `<div class="bar-value">${count}</div><div class="bar" style="height: ${heightPct}%; background: ${bgStyle};"></div>`;
                        barWrapper.onclick = (e) => {
                            e.stopPropagation();
                            openDrilldownChart(model, wt, 1, null, null);
                        };
                        trackDiv.appendChild(barWrapper);
                    }
                });

                const equipCount = modelEquipCountSet[model] ? modelEquipCountSet[model].size : 0;
                const labelDiv = document.createElement('div');
                labelDiv.className = 'bar-label';
                labelDiv.style.textAlign = 'right';
                labelDiv.innerHTML = `<div style="color: var(--c-text); font-weight: 500;">${escapeHtml(model)}</div><div style="font-size: 10px; color: var(--c-text-muted); margin-top: 2px;">(${equipCount})</div>`;
                labelDiv.title = `${model} (장비 대수: ${equipCount}대)`;
                groupDiv.appendChild(trackDiv);
                groupDiv.appendChild(labelDiv);

                if (totalInGroup > 0) {
                    const computedMinWidth = Math.max(36, totalInGroup * 20);
                    groupDiv.style.minWidth = computedMinWidth + 'px';
                    targetContainer.appendChild(groupDiv);
                }
            });
        };

        if (!window.chartRenderers) window.chartRenderers = [];
        window.chartRenderers.push(renderInner);

        renderInner();
    };

    drawEquipModelChart(equipModelContainer, equipModelYAxis, equipModelLegend);

    // ----------------------------------------------------------------------
    // [추가] 월별 통계 (기간 설정의 시작 월 ~ 끝 월, 예: 1~11월 → 1월부터 11월까지)
    // ----------------------------------------------------------------------
    const getMonthRange = (dataObjs) => {
        const period = window.sortChartPeriod || {};
        let start = /^\d{4}-\d{2}/.test(period.startDate || '') ? period.startDate.slice(0, 7) : '';
        let end = /^\d{4}-\d{2}/.test(period.endDate || '') ? period.endDate.slice(0, 7) : '';
        const dataMonths = Array.from(new Set(dataObjs.flatMap(o => Object.keys(o)))).sort();
        if (!start) start = dataMonths[0] || '';
        if (!end) end = dataMonths[dataMonths.length - 1] || '';
        if (!start || !end || start > end) return dataMonths;
        const months = [];
        let [y, m] = start.split('-').map(Number);
        const [ey, em] = end.split('-').map(Number);
        while ((y < ey || (y === ey && m <= em)) && months.length < 120) {
            months.push(`${y}-${String(m).padStart(2, '0')}`);
            m++;
            if (m > 12) { m = 1; y++; }
        }
        return months;
    };
    const monthRange = getMonthRange([monthlyTypeData]);
    const isSingleYear = new Set(monthRange.map(mo => mo.slice(0, 4))).size <= 1;
    const monthLabel = (mo) => isSingleYear ? `${Number(mo.slice(5, 7))}월` : `${mo.slice(2, 4)}.${mo.slice(5, 7)}`;

    // 월(가로축) × 항목(막대, 범례) 차트. 모양·범례 클릭 필터·CSV 는 장비별 작업 현황과 동일
    //  opts.onSeriesSelect(항목|null): 범례로 항목을 고르거나 해제할 때 호출
    //  opts.register === false: 사업장 필터 동기화 목록(chartRenderers)에 등록하지 않음 (다시 그려지는 하위 그래프용)
    const drawMonthlyChart = (dataObj, months, baseOrder, colorMap, seriesTitle, targetContainer, targetYAxis, targetLegend, opts = {}) => {
        if (!targetContainer || !targetYAxis) return null;

        const card = targetContainer.closest('.sort-full-chart');
        let titleEl = null;
        let exportBtn = null;
        if (card) {
            titleEl = card.querySelector('h3, .card-title, .status-group-title') || card.firstElementChild;
            if (titleEl) {
                const newTitleEl = titleEl.cloneNode(true);
                titleEl.parentNode.replaceChild(newTitleEl, titleEl);
                titleEl = newTitleEl;
                titleEl.style.display = 'flex';
                titleEl.style.justifyContent = 'space-between';
                titleEl.style.alignItems = 'center';
                exportBtn = titleEl.querySelector('.btn-export-chart-csv');
                if (!exportBtn) {
                    exportBtn = document.createElement('button');
                    exportBtn.className = 'btn-export-chart-csv';
                    exportBtn.innerHTML = '⬇️ CSV';
                    exportBtn.title = '차트 데이터 CSV 추출';
                    exportBtn.style.cssText = 'padding: 2px 6px; font-size: 11px; cursor: pointer; border-radius: 4px; border: 1px solid var(--c-border); background: transparent; color: var(--c-text-muted); margin-left: auto;';
                    titleEl.appendChild(exportBtn);
                }
            }
        }

        const getSiteGroupName = (s) => {
            try {
                const meta = JSON.parse(localStorage.getItem(`site_meta_${s}`));
                if (meta && meta.group) return meta.group;
            } catch (e) { }
            return '기타사업장';
        };
        const isMatchSite = (site) => {
            // [추가] 월별 통계 사업장 구분 필터 (월별 작업 구분 현황 위 버튼)
            if (window.sortMonthlySiteGroup && getSiteGroupName(site) !== window.sortMonthlySiteGroup) return false;
            const filter = window.chartSelectedSiteFilter;
            if (!filter) return true;
            if (filter === site) return true;
            return getSiteGroupName(site) === filter;
        };

        const fallbackColors = ['#1f6feb', '#f0883e', '#da3633', '#1b7c83', '#8b949e', '#a371f7', '#56d364',
            '#d29922', '#0096D6', '#db61a2', '#3fb950', '#e3b341', '#79c0ff', '#ff7b72'];
        let selectedSeriesFilter = null;
        const notifySelect = () => { if (typeof opts.onSeriesSelect === 'function') opts.onSeriesSelect(selectedSeriesFilter); };

        const renderInner = () => {
            // 사업장 필터 반영해서 월 → 항목 건수 합산
            const currentDataObj = {};
            const activeSeries = new Set();
            months.forEach(mo => {
                currentDataObj[mo] = {};
                Object.entries(dataObj[mo] || {}).forEach(([site, seriesObj]) => {
                    if (!isMatchSite(site)) return;
                    Object.entries(seriesObj).forEach(([key, count]) => {
                        currentDataObj[mo][key] = (currentDataObj[mo][key] || 0) + count;
                        if (count > 0) activeSeries.add(key);
                    });
                });
            });

            const order = [...baseOrder];
            Array.from(activeSeries).sort().forEach(k => { if (!order.includes(k)) order.push(k); });
            const seriesList = order.filter(k => activeSeries.has(k));
            const colorOf = (k) => colorMap[k] || fallbackColors[order.indexOf(k) % fallbackColors.length];
            if (selectedSeriesFilter && !activeSeries.has(selectedSeriesFilter)) { selectedSeriesFilter = null; notifySelect(); }
            const visibleSeries = seriesList.filter(k => !selectedSeriesFilter || k === selectedSeriesFilter);

            // [추가] 펼치기: 선택한 항목의 월별 막대를 하위 구분(예: 사업장 구분)별 막대로 나눠 표시
            //  opts.getExpanded(항목) → { dataObj: { 월: { 사업장: { 하위구분: 건수 } } }, order, colorMap } 또는 null(접힘)
            const expanded = (selectedSeriesFilter && typeof opts.getExpanded === 'function') ? opts.getExpanded(selectedSeriesFilter) : null;
            let barData = currentDataObj;
            let barSeries = visibleSeries;
            let barColor = colorOf;
            let barName = (k) => k;
            if (expanded) {
                const expData = {};
                const expActive = new Set();
                months.forEach(mo => {
                    expData[mo] = {};
                    Object.entries(expanded.dataObj[mo] || {}).forEach(([site, subObj]) => {
                        if (!isMatchSite(site)) return;
                        Object.entries(subObj).forEach(([g, c]) => {
                            expData[mo][g] = (expData[mo][g] || 0) + c;
                            if (c > 0) expActive.add(g);
                        });
                    });
                });
                const eOrder = [...(expanded.order || [])];
                Array.from(expActive).sort().forEach(g => { if (!eOrder.includes(g)) eOrder.push(g); });
                barData = expData;
                barSeries = eOrder.filter(g => expActive.has(g));
                barColor = (g) => (expanded.colorMap || {})[g] || fallbackColors[eOrder.indexOf(g) % fallbackColors.length];
                barName = (g) => `${selectedSeriesFilter} / ${g}`;
            }

            let maxCount = 0;
            months.forEach(mo => barSeries.forEach(k => { maxCount = Math.max(maxCount, barData[mo][k] || 0); }));

            if (maxCount === 0) {
                targetContainer.innerHTML = '<div class="list-empty-msg sort-chart-empty">표시할 데이터가 없습니다.</div>';
                if (targetLegend) targetLegend.innerHTML = '';
                if (targetYAxis) targetYAxis.innerHTML = '';
                return;
            }

            let yAxisMax = 10;
            if (maxCount > 10) yAxisMax = Math.ceil(maxCount / 5) * 5;
            targetYAxis.innerHTML = '';
            for (let i = 0; i <= 5; i++) {
                const div = document.createElement('div');
                div.textContent = Math.round((yAxisMax / 5) * i);
                targetYAxis.appendChild(div);
            }

            // 범례 (클릭 시 해당 항목만 보기 / 다시 클릭 시 전체)
            if (targetLegend) {
                targetLegend.innerHTML = '';
                seriesList.forEach(k => {
                    const legDiv = document.createElement('div');
                    legDiv.className = 'legend-item';
                    if (selectedSeriesFilter && selectedSeriesFilter !== k) legDiv.classList.add('faded');
                    legDiv.innerHTML = `<div class="legend-color-box" style="background:${colorOf(k)};"></div><span title="${escapeHtml(k)}">${escapeHtml(k)}</span>`;
                    legDiv.onclick = () => {
                        selectedSeriesFilter = (selectedSeriesFilter === k) ? null : k;
                        renderInner();
                        notifySelect();
                    };
                    // [추가] 선택된 항목 옆에 붙일 버튼 등 (opts.legendExtra)
                    if (typeof opts.legendExtra === 'function' && selectedSeriesFilter === k) opts.legendExtra(k, legDiv);
                    targetLegend.appendChild(legDiv);
                    // [추가] 펼친 항목 아래에 하위 구분(사업장 구분) 색 표시
                    if (expanded && selectedSeriesFilter === k) {
                        barSeries.forEach(g => {
                            const sub = document.createElement('div');
                            sub.className = 'legend-item legend-sub';
                            sub.innerHTML = `<div class="legend-color-box" style="background:${barColor(g)};"></div><span title="${escapeHtml(g)}">${escapeHtml(g)}</span>`;
                            targetLegend.appendChild(sub);
                        });
                    }
                });
            }

            // CSV (월 × 항목, 합계)
            if (exportBtn && titleEl) {
                exportBtn.onclick = (e) => {
                    e.stopPropagation();
                    let csvContent = '﻿';
                    // 펼친 상태면 하위 구분(사업장 구분)별, 아니면 항목별
                    const csvSeries = expanded ? barSeries : seriesList;
                    const csvData = expanded ? barData : currentDataObj;
                    csvContent += `월,${csvSeries.map(k => '"' + String(expanded ? barName(k) : k).replace(/"/g, '""') + '"').join(',')},합계\n`;
                    months.forEach(mo => {
                        let total = 0;
                        const row = [mo];
                        csvSeries.forEach(k => { const v = csvData[mo][k] || 0; row.push(v); total += v; });
                        row.push(total);
                        csvContent += row.join(',') + '\n';
                    });
                    const rawTitle = titleEl.cloneNode(true);
                    rawTitle.querySelectorAll('.btn-export-chart-csv, .sort-monthly-mode-group').forEach(el => el.remove());
                    const titleName = rawTitle.textContent.trim().replace(/\s+/g, '_');
                    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `SORT_통계_${titleName}_${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    logActionToServer('EXPORT_CSV', '정렬/통계 차트 데이터 CSV 내보내기 (' + titleName + ')');
                };
            }

            // 월 순서대로 막대 그룹 (건수가 없는 달도 자리 유지)
            targetContainer.innerHTML = '';
            months.forEach(mo => {
                const groupDiv = document.createElement('div');
                groupDiv.className = 'sort-bar-group type-group';
                const trackDiv = document.createElement('div');
                trackDiv.className = 'bar-track';
                let barCount = 0;
                let monthTotal = 0;
                // [변경] 달마다 건수가 많은 막대부터 표시 (같으면 범례 순서)
                const seriesByCount = [...barSeries].sort((a, b) =>
                    ((barData[mo][b] || 0) - (barData[mo][a] || 0)) || (barSeries.indexOf(a) - barSeries.indexOf(b)));
                seriesByCount.forEach(k => {
                    const count = barData[mo][k] || 0;
                    if (count <= 0) return;
                    barCount++;
                    monthTotal += count;
                    const barWrapper = document.createElement('div');
                    barWrapper.className = 'multi-bar-wrapper';
                    barWrapper.title = `${mo} - ${barName(k)}: ${count}건`;
                    barWrapper.innerHTML = `<div class="bar-value">${count}</div><div class="bar" style="height: ${(count / yAxisMax) * 100}%; background: ${barColor(k)};"></div>`;
                    trackDiv.appendChild(barWrapper);
                });
                const labelDiv = document.createElement('div');
                labelDiv.className = 'bar-label';
                labelDiv.textContent = monthLabel(mo);
                labelDiv.title = `${mo} (${seriesTitle} 합계 ${monthTotal}건)`;
                groupDiv.appendChild(trackDiv);
                groupDiv.appendChild(labelDiv);
                groupDiv.style.minWidth = Math.max(36, barCount * 20) + 'px';
                targetContainer.appendChild(groupDiv);
            });
        };

        if (opts.register !== false) {
            if (!window.chartRenderers) window.chartRenderers = [];
            window.chartRenderers.push(renderInner);
        }
        renderInner();
        return renderInner;
    };

    // [추가] 월별 세부구분 현황 (연쇄)
    //  - 월별 작업 구분 현황 범례에서 작업 구분 선택 → 세부구분 1 월별 그래프
    //  - 세부구분 1 그래프 범례에서 항목 선택 → 세부구분 2 월별 그래프 → 같은 방식으로 세부구분 3
    //  - 상위에서 선택을 바꾸거나 해제하면 그 아래 그래프는 닫힘
    const detailLevels = [1, 2, 3].map(n => {
        const p = n === 1 ? 'sort-monthly-detail' : `sort-monthly-detail${n}`;
        return {
            n,
            wrapper: document.getElementById(`${p}-wrapper`),
            titleId: `${p}-title`,
            container: document.getElementById(`${p}-chart-container`),
            yAxis: document.getElementById(`${p}-y-axis`),
            legend: document.getElementById(`${p}-legend`),
            render: null   // 현재 표시 중인 그래프 (사업장 필터 변경 시 다시 그림)
        };
    });
    if (!window.chartRenderers) window.chartRenderers = [];
    window.chartRenderers.push(() => detailLevels.forEach(lv => { if (lv.render) lv.render(); }));

    const hideDetailFrom = (n) => {
        detailLevels.forEach(lv => {
            if (lv.n < n) return;
            lv.render = null;
            if (lv.wrapper) lv.wrapper.style.display = 'none';
        });
    };

    // path: { type, d1, d2 } - n 단계 그래프는 path 로 거른 작업들의 세부구분 n 을 월별로 표시
    // mode (1단계 그래프만): 1 = 세부구분 1 (범례 클릭 시 아래로 2·3 이어서 표시)
    //                       2 / 3 = 상위 구분 없이 해당 작업 전체의 세부구분 2 / 3 (장비별 통계 세부 그래프와 같은 방식)
    const showDetailLevel = (n, path, mode = 1) => {
        const lv = detailLevels[n - 1];
        if (!lv || !lv.wrapper) return;
        const key = (n === 1) ? mode : n;
        const dataObj = {};
        monthlyDetailRows.forEach(r => {
            if (r.type !== path.type) return;
            if (n >= 2 && r.d1 !== path.d1) return;
            if (n >= 3 && r.d2 !== path.d2) return;
            addMonthly(dataObj, r.month, r.site, r['d' + key]);
        });
        lv.wrapper.style.display = 'flex';
        const crumbs = [path.type, path.d1, path.d2].slice(0, n).join(' > ');
        const titleSpan = document.getElementById(lv.titleId);
        if (titleSpan) {
            titleSpan.textContent = (n === 1 && key > 1)
                ? `월별 세부구분 ${key} 현황 - ${crumbs} (전체)`
                : `월별 세부구분 ${key === 1 ? '' : key + ' '}현황 - ${crumbs}`;
        }
        lv.render = drawMonthlyChart(dataObj, monthRange, [], {}, crumbs, lv.container, lv.yAxis, lv.legend, {
            register: false,
            onSeriesSelect: (v) => {
                hideDetailFrom(n + 1);
                // 세부구분 1 보기에서만 아래로 이어서 표시 (2·3 전체 보기는 범례 = 항목 필터)
                if (v && key === n && n < 3) showDetailLevel(n + 1, Object.assign({}, path, { ['d' + n]: v }));
            }
        });
        // 1단계 그래프의 세부구분 1/2/3 전환 버튼 (제목줄은 그릴 때마다 새로 복제되므로 매번 연결)
        if (n === 1) {
            lv.wrapper.querySelectorAll('.sort-monthly-mode-btn').forEach(btn => {
                const lvNum = Number(btn.dataset.level);
                btn.classList.toggle('active', lvNum === key);
                btn.onclick = (e) => {
                    e.stopPropagation();
                    if (lvNum === key) return;
                    hideDetailFrom(2);
                    showDetailLevel(1, path, lvNum);
                };
            });
        }
        setTimeout(() => lv.wrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    };
    hideDetailFrom(1); // 새 검색 시 닫힘

    // [추가] 월별 작업 구분 현황 [펼치기]: 범례에서 고른 작업 구분의 월별 막대를 사업장 구분별 막대로 나눠 표시
    let monthlyTypeExpanded = false;
    const getTypeExpanded = (type) => {
        if (!monthlyTypeExpanded) return null;
        const dataObj = {};
        monthlyDetailRows.forEach(r => {
            if (r.type === type) addMonthly(dataObj, r.month, r.site, getRowSiteGroup(r.site));
        });
        return {
            dataObj,
            order: ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'],
            colorMap: { 'SEC': '#034EA2', 'SKH 이천': '#eb371f', 'SKH 청주': '#F37021', '기타사업장': '#8957e5', 'SCS 서안': '#0096D6', 'SKH 우시': '#d29922', '기타 해외': '#00a8a8', '개발': '#db61a2', '기타': '#1b7c83' }
        };
    };

    let monthlyTypeRender = null;
    monthlyTypeRender = drawMonthlyChart(monthlyTypeData, monthRange,
        ['정기', '비정기', '고객대응', '용액제조', '온라인점검'],
        { '정기': '#238636', '비정기': '#eb371f', '고객대응': '#d29922', '용액제조': '#8957e5', '온라인점검': '#0078d4' },
        '작업', monthlyTypeContainer, monthlyTypeYAxis, monthlyTypeLegend,
        {
            onSeriesSelect: (t) => {
                hideDetailFrom(1);
                if (t) showDetailLevel(1, { type: t });
                if (!t) monthlyTypeExpanded = false;   // 선택 해제 시 접힘 (다른 구분을 고르면 펼친 상태 유지)
            },
            getExpanded: getTypeExpanded,
            legendExtra: (k, legDiv) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'sort-legend-expand-btn';
                btn.textContent = monthlyTypeExpanded ? '접기' : '펼치기';
                btn.title = monthlyTypeExpanded ? '사업장 구분별 막대 접기' : `${k} 작업을 사업장 구분별 막대로 펼치기`;
                btn.onclick = (e) => {
                    e.stopPropagation(); // 범례 선택 해제 방지
                    monthlyTypeExpanded = !monthlyTypeExpanded;
                    if (monthlyTypeRender) monthlyTypeRender();
                };
                legDiv.appendChild(btn);
            }
        });

    // [추가] 월별 통계 사업장 구분 필터 버튼 (전체 / SEC / SKH 이천 …) - 검색 결과에 있는 구분만 표시, 선택은 다시 검색해도 유지
    const renderMonthlySiteFilter = () => {
        if (!monthlySiteFilterEl) return;
        const groupOrder = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
        const present = new Set();
        Object.values(monthlyTypeData).forEach(siteObj => Object.keys(siteObj).forEach(site => present.add(getRowSiteGroup(site))));
        const groups = groupOrder.filter(g => present.has(g));
        Array.from(present).sort().forEach(g => { if (!groups.includes(g)) groups.push(g); });
        if (window.sortMonthlySiteGroup && !present.has(window.sortMonthlySiteGroup)) window.sortMonthlySiteGroup = null;

        monthlySiteFilterEl.innerHTML = '<span class="sort-monthly-site-filter-label">사업장 구분</span>';
        [null, ...groups].forEach(g => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'sort-monthly-site-chip' + ((window.sortMonthlySiteGroup || null) === g ? ' active' : '');
            btn.textContent = g || '전체';
            btn.onclick = () => {
                if ((window.sortMonthlySiteGroup || null) === g) return;
                window.sortMonthlySiteGroup = g;
                renderMonthlySiteFilter();
                if (monthlyTypeRender) monthlyTypeRender();
                detailLevels.forEach(lv => { if (lv.render) lv.render(); });
            };
            monthlySiteFilterEl.appendChild(btn);
        });
    };
    const prevMonthlySiteGroup = window.sortMonthlySiteGroup || null;
    renderMonthlySiteFilter();
    // 이전 검색에서 고른 구분이 이번 결과에 없어 전체로 바뀌었으면 다시 그림
    if (prevMonthlySiteGroup && !window.sortMonthlySiteGroup && monthlyTypeRender) monthlyTypeRender();

    // [추가] 장비 모델 세부구분(1 -> 2 -> 3) 순차 드릴다운 연동 차트 구현
    let isDrilldownGrouped = true; // [요청] 초기에는 사업장 구분별로 그룹화 표시
    let drilldownState = {
        active: false,
        model: null,
        workType: null,
        level: 1, // 1: 세부구분 1, 2: 세부구분 2, 3: 세부구분 3
        d1: null,
        d2: null
    };

    // 행 단위 세부구분 1, 2, 3 정밀 파싱 헬퍼 함수
    const getRowParsedDetails = (row) => {
        let d1 = '';
        let d2 = '';
        let d3 = '';
        if (row.detailType && row.detailType.includes(' > ')) {
            const parts = row.detailType.split(' > ');
            d1 = parts[0].trim();
            d2 = parts[1] ? parts[1].trim() : '-';
            d3 = parts[2] ? parts[2].trim() : '-';
        } else {
            d1 = row.detailType || '-';
            d2 = '-';
            d3 = '-';
        }
        if (row.detailType3 && row.detailType3 !== '미지정') {
            d3 = row.detailType3;
        } else if (row.detailType3 === '미지정' && (d3 === '' || d3 === '-')) {
            d3 = '미지정';
        }

        if (row.type === '비정기' && (d3 === '-' || !d3 || d3 === '미지정') && row.content) {
            const items = window.splitSafetyContent(row.content);
            for (const item of items) {
                let cleanItem = item.replace(/^\[[^\]]+\]\s*/g, '').trim();
                if (cleanItem.includes(' - ')) {
                    d3 = cleanItem.split(' - ')[0].trim();
                    break;
                } else {
                    const defaultKeywords = ["현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상", "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"];
                    if (defaultKeywords.includes(cleanItem)) {
                        d3 = cleanItem;
                        break;
                    }
                }
            }
        }

        return {
            d1: d1 || '미지정',
            d2: d2 || '미지정',
            d3: d3 || '미지정'
        };
    };

    const openDrilldownChart = (model, workType, level, d1 = null, d2 = null, isGlobalMode = false) => {
        drilldownState = {
            active: true,
            model,
            workType,
            level,
            d1,
            d2,
            isGlobalMode
        };
        const wrapper = document.getElementById('sort-drilldown-wrapper');
        if (wrapper) {
            wrapper.style.display = 'flex';
            setTimeout(() => {
                wrapper.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 50);
        }
        renderDrilldownChart();
    };

    const renderDrilldownChart = () => {
        const wrapper = document.getElementById('sort-drilldown-wrapper');
        const container = document.getElementById('sort-drilldown-chart-container');
        const yAxis = document.getElementById('sort-drilldown-y-axis');
        const legend = document.getElementById('sort-drilldown-legend');
        const titleEl = document.getElementById('drilldown-title');
        const backBtn = document.getElementById('btn-drilldown-back');
        const closeBtn = document.getElementById('btn-drilldown-close');
        const exportBtn = document.getElementById('btn-drilldown-export-csv');
        const btnLevel1 = document.getElementById('btn-drilldown-level1');
        const btnLevel2 = document.getElementById('btn-drilldown-level2');
        const btnLevel3 = document.getElementById('btn-drilldown-level3');

        if (!wrapper || !container || !yAxis) return;
        if (!drilldownState.active) {
            wrapper.style.display = 'none';
            return;
        }

        const { model, workType, level, d1, d2, isGlobalMode } = drilldownState;

        // 닫기 버튼 이벤트
        if (closeBtn) {
            closeBtn.onclick = () => {
                drilldownState.active = false;
                wrapper.style.display = 'none';
            };
        }

        // [추가] 세부구분 모드 직접 전환 버튼 이벤트 (상위필터 무관 전체 빈도수 조회)
        if (btnLevel1) {
            btnLevel1.onclick = () => openDrilldownChart(model, workType, 1, null, null, false);
        }
        if (btnLevel2) {
            btnLevel2.onclick = () => openDrilldownChart(model, workType, 2, null, null, true);
        }
        if (btnLevel3) {
            btnLevel3.onclick = () => openDrilldownChart(model, workType, 3, null, null, true);
        }

        // 모드 버튼 스타일 동기화
        const updateModeBtnStyles = () => {
            const list = [
                { btn: btnLevel1, active: level === 1 },
                { btn: btnLevel2, active: level === 2 && isGlobalMode },
                { btn: btnLevel3, active: level === 3 && isGlobalMode }
            ];
            list.forEach(({ btn, active }) => {
                if (!btn) return;
                if (active) {
                    btn.style.background = '#1f6feb';
                    btn.style.borderColor = '#1f6feb';
                    btn.style.color = '#ffffff';
                    btn.style.fontWeight = 'bold';
                } else {
                    btn.style.background = 'transparent';
                    btn.style.borderColor = 'var(--c-border)';
                    btn.style.color = 'var(--c-text-muted)';
                    btn.style.fontWeight = 'normal';
                }
            });
        };
        updateModeBtnStyles();

        if (titleEl) {
            titleEl.style.cursor = 'pointer';
            titleEl.title = isDrilldownGrouped ? '클릭 시 개별 사업장 보기로 전환' : '클릭 시 사업장 구분별 보기로 전환';
            titleEl.onclick = () => {
                isDrilldownGrouped = !isDrilldownGrouped;
                window.chartSelectedSiteFilter = null; // 뷰 전환 시 전역 필터 해제
                if (window.chartRenderers) window.chartRenderers.forEach(fn => fn());
                if (typeof renderSortListTableOnly === 'function') renderSortListTableOnly();
            };
        }

        // 뒤로가기 버튼 이벤트 및 타이틀 설정
        if (level === 1) {
            if (backBtn) backBtn.style.display = 'none';
            if (titleEl) titleEl.innerHTML = `[${escapeHtml(model)}] ${escapeHtml(workType)} <span style="color: var(--c-text-muted); font-weight: normal;">&gt; 세부구분 1별 빈도수</span>`;
        } else if (level === 2) {
            if (isGlobalMode) {
                if (backBtn) backBtn.style.display = 'none';
                if (titleEl) titleEl.innerHTML = `[${escapeHtml(model)}] ${escapeHtml(workType)} <span style="color: var(--c-blue);">&gt; 전체 세부구분 2별 총빈도수</span>`;
            } else {
                if (backBtn) {
                    backBtn.style.display = 'inline-block';
                    backBtn.textContent = '◀ 세부구분 1';
                    backBtn.onclick = () => openDrilldownChart(model, workType, 1, null, null, false);
                }
                if (titleEl) titleEl.innerHTML = `[${escapeHtml(model)}] ${escapeHtml(workType)} &gt; <span style="color: var(--c-blue);">${escapeHtml(d1)}</span> <span style="color: var(--c-text-muted); font-weight: normal;">&gt; 세부구분 2별 빈도수</span>`;
            }
        } else if (level === 3) {
            if (isGlobalMode) {
                if (backBtn) backBtn.style.display = 'none';
                if (titleEl) titleEl.innerHTML = `[${escapeHtml(model)}] ${escapeHtml(workType)} <span style="color: var(--c-blue);">&gt; 전체 세부구분 3별 총빈도수</span>`;
            } else {
                if (backBtn) {
                    backBtn.style.display = 'inline-block';
                    if (d1) {
                        backBtn.textContent = '◀ 세부구분 2';
                        backBtn.onclick = () => openDrilldownChart(model, workType, 2, d1, null, false);
                    } else {
                        backBtn.textContent = '◀ 전체 세부구분 2';
                        backBtn.onclick = () => openDrilldownChart(model, workType, 2, null, null, true);
                    }
                }
                if (titleEl) {
                    if (d1) {
                        titleEl.innerHTML = `[${escapeHtml(model)}] ${escapeHtml(workType)} &gt; ${escapeHtml(d1)} &gt; <span style="color: var(--c-blue);">${escapeHtml(d2)}</span> <span style="color: var(--c-text-muted); font-weight: normal;">&gt; 세부구분 3별 빈도수</span>`;
                    } else {
                        titleEl.innerHTML = `[${escapeHtml(model)}] ${escapeHtml(workType)} &gt; <span style="color: var(--c-blue);">${escapeHtml(d2)}</span> <span style="color: var(--c-text-muted); font-weight: normal;">&gt; 세부구분 3별 빈도수</span>`;
                    }
                }
            }
        }

        // 사업장 그룹 매칭 함수
        const getSiteGroupName = (s) => {
            try {
                const meta = JSON.parse(localStorage.getItem(`site_meta_${s}`));
                if (meta && meta.group) return meta.group;
            } catch (e) { }
            return '기타사업장';
        };

        const isMatchSite = (siteOrGroup) => {
            const filter = window.chartSelectedSiteFilter;
            if (!filter) return true;
            if (filter === siteOrGroup) return true;
            if (isDrilldownGrouped) {
                return getSiteGroupName(filter) === siteOrGroup;
            } else {
                return getSiteGroupName(siteOrGroup) === filter;
            }
        };

        // 데이터 필터링 및 집계: rawDataObj[category][site] = count
        // (범례 표시를 위해 모든 사업장 목록을 수집해야 하므로 results 수집 시점에는 site 필터를 적용하지 않음)
        const rawDataObj = {};
        const activeSites = new Set();

        results.forEach(row => {
            if (row.status !== '완료') return;
            const rModel = row.modelName || row.equipName || (row.equipRaw ? row.equipRaw.split('::')[0] : '기타');
            const rType = row.type || '기타';

            if (rModel !== model || rType !== workType) return;

            const parsed = getRowParsedDetails(row);

            if (level === 1) {
                const cat = parsed.d1 || '미지정';
                if (!rawDataObj[cat]) rawDataObj[cat] = {};
                rawDataObj[cat][row.site] = (rawDataObj[cat][row.site] || 0) + 1;
                activeSites.add(row.site);
            } else if (level === 2) {
                if (!isGlobalMode && parsed.d1 !== d1) return;
                const cat = parsed.d2 || '미지정';
                if (!rawDataObj[cat]) rawDataObj[cat] = {};
                rawDataObj[cat][row.site] = (rawDataObj[cat][row.site] || 0) + 1;
                activeSites.add(row.site);
            } else if (level === 3) {
                if (!isGlobalMode) {
                    if (d1 && parsed.d1 !== d1) return;
                    if (d2 && parsed.d2 !== d2) return;
                }
                const cat = parsed.d3 || '미지정';
                if (!rawDataObj[cat]) rawDataObj[cat] = {};
                rawDataObj[cat][row.site] = (rawDataObj[cat][row.site] || 0) + 1;
                activeSites.add(row.site);
            }
        });

        // [핵심] 사업장 구분(그룹화) 또는 개별 사업장 단위 데이터 가공
        let currentDataObj = rawDataObj;
        let currentSitesArray = Array.from(activeSites).sort();

        if (isDrilldownGrouped) {
            const groupedDataObj = {};
            const groupedSitesSet = new Set();

            Object.keys(rawDataObj).forEach(cat => {
                groupedDataObj[cat] = {};
                Object.keys(rawDataObj[cat]).forEach(site => {
                    let groupName = getSiteGroupName(site);
                    groupedSitesSet.add(groupName);
                    groupedDataObj[cat][groupName] = (groupedDataObj[cat][groupName] || 0) + rawDataObj[cat][site];
                });
            });

            currentDataObj = groupedDataObj;
            const order = ['SEC', 'SKH 이천', 'SKH 청주', '기타사업장', 'SCS 서안', 'SKH 우시', '기타 해외', '개발', '기타'];
            currentSitesArray = order.filter(name => groupedSitesSet.has(name));
            Array.from(groupedSitesSet).forEach(name => {
                if (!order.includes(name)) currentSitesArray.push(name);
            });
        }

        // 사업장 구분(그룹) 및 개별 사업장별 고유 색상 맵핑
        const siteColors = ['#1f6feb', '#3fb950', '#d29922', '#8957e5', '#da3633', '#f0883e', '#0078d4', '#8b949e'];
        const siteColorMap = {};

        if (isDrilldownGrouped) {
            currentSitesArray.forEach(site => {
                let color = '#8957e5';
                if (site === 'SEC') color = '#034EA2';
                else if (site === 'SKH 이천') color = '#eb371f';
                else if (site === 'SKH 청주') color = '#F37021';
                else if (site === 'SCS 서안') color = '#0096D6';
                else if (site === 'SKH 우시') color = '#d29922';
                else if (site === '기타 해외') color = '#00a8a8';
                else if (site === '개발') color = '#db61a2';
                else if (site === '기타') color = '#1b7c83';
                siteColorMap[site] = color;
            });
        } else {
            currentSitesArray.forEach((site, idx) => {
                siteColorMap[site] = siteColors[idx % siteColors.length];
            });
        }

        // Y축 최대값 계산 및 활성 사업장 집계 (현재 선택된 사업장 필터 반영)
        let maxCount = 0;
        const activeSitesInChart = new Set();
        Object.values(currentDataObj).forEach(siteCounts => {
            Object.entries(siteCounts).forEach(([site, cnt]) => {
                if (cnt > 0) activeSitesInChart.add(site);
            });
            let catTotal = 0;
            Object.entries(siteCounts).forEach(([site, cnt]) => {
                if (!isMatchSite(site)) return;
                catTotal += cnt;
            });
            if (catTotal > maxCount) maxCount = catTotal;
        });

        // 범례 렌더링 (클릭 시 해당 사업장 필터 토글)
        if (legend) {
            legend.innerHTML = '';
            currentSitesArray.forEach(site => {
                if (!activeSitesInChart.has(site)) return;
                const isFaded = !isMatchSite(site);
                const legDiv = document.createElement('div');
                legDiv.className = 'legend-item';
                if (isFaded) legDiv.classList.add('faded');
                legDiv.innerHTML = `<div class="legend-color-box" style="background:${siteColorMap[site]};"></div><span title="${escapeHtml(site)}">${escapeHtml(site)}</span>`;
                legDiv.style.cursor = 'pointer';
                legDiv.onclick = () => {
                    if (window.chartSelectedSiteFilter === site) {
                        window.chartSelectedSiteFilter = null; // 토글 해제 (전체 보기)
                    } else {
                        window.chartSelectedSiteFilter = site; // 해당 사업장/구분 필터 설정
                    }
                    if (window.chartRenderers) window.chartRenderers.forEach(fn => fn());
                    if (typeof renderSortListTableOnly === 'function') renderSortListTableOnly();
                };
                legend.appendChild(legDiv);
            });
        }

        if (maxCount === 0) {
            container.innerHTML = '<div class="list-empty-msg sort-chart-empty" style="padding: 40px; text-align: center; color: var(--c-text-muted);">해당 조건에 해당하는 세부 작업 내역이 없습니다.</div>';
            if (yAxis) yAxis.innerHTML = '';
            return;
        }

        let yAxisMax = 10;
        if (maxCount > 10) yAxisMax = Math.ceil(maxCount / 5) * 5;

        yAxis.innerHTML = '';
        for (let i = 0; i <= 5; i++) {
            const val = Math.round((yAxisMax / 5) * i);
            const div = document.createElement('div');
            div.textContent = val;
            yAxis.appendChild(div);
        }

        // 엑셀(다중 시트: 세부구분 1, 2, 3) 내보내기 버튼 이벤트
        if (exportBtn) {
            exportBtn.onclick = (e) => {
                e.stopPropagation();
                const modeLabel = isDrilldownGrouped ? '사업장구분' : '사업장';
                const sitesForExport = currentSitesArray.filter(s => isMatchSite(s));

                // 시트별 데이터 빌더 함수
                const buildSheetData = (dKey, headerTitle) => {
                    const countsObj = {};
                    results.forEach(row => {
                        if (row.status !== '완료') return;
                        const rModel = row.modelName || row.equipName || (row.equipRaw ? row.equipRaw.split('::')[0] : '기타');
                        const rType = row.type || '기타';
                        if (rModel !== model || rType !== workType) return;
                        if (!isMatchSite(row.site)) return;

                        const parsed = getRowParsedDetails(row);
                        const cat = parsed[dKey] || '미지정';
                        if (!countsObj[cat]) countsObj[cat] = {};

                        let siteCol = row.site;
                        if (isDrilldownGrouped) {
                            siteCol = getSiteGroupName(row.site);
                        }
                        countsObj[cat][siteCol] = (countsObj[cat][siteCol] || 0) + 1;
                    });

                    const rows = [];
                    // 헤더 행
                    rows.push([headerTitle, ...sitesForExport, '총합계']);

                    // 정렬 (총합계 내림차순)
                    const sortedCats = Object.keys(countsObj).map(cat => {
                        let total = 0;
                        sitesForExport.forEach(site => {
                            total += (countsObj[cat][site] || 0);
                        });
                        return { cat, total };
                    }).filter(item => item.total > 0).sort((a, b) => {
                        if (b.total !== a.total) return b.total - a.total;
                        return (a.cat || '').localeCompare(b.cat || '');
                    });

                    sortedCats.forEach(({ cat, total }) => {
                        const row = [cat];
                        sitesForExport.forEach(site => {
                            row.push(countsObj[cat][site] || 0);
                        });
                        row.push(total);
                        rows.push(row);
                    });

                    return rows;
                };

                if (typeof XLSX !== 'undefined') {
                    const wb = XLSX.utils.book_new();

                    const sheetConfigs = [
                        { dKey: 'd1', name: '세부구분 1' },
                        { dKey: 'd2', name: '세부구분 2' },
                        { dKey: 'd3', name: '세부구분 3' }
                    ];

                    sheetConfigs.forEach(({ dKey, name }) => {
                        const sheetData = buildSheetData(dKey, name);
                        const ws = XLSX.utils.aoa_to_sheet(sheetData);

                        // 열 너비 자동 맞춤
                        const colWidths = [{ wch: 30 }];
                        for (let i = 0; i < sitesForExport.length; i++) {
                            colWidths.push({ wch: 14 });
                        }
                        colWidths.push({ wch: 14 }); // 총합계 열
                        ws['!cols'] = colWidths;

                        // 헤더 셀 스타일 적용 (배경색, 굵게, 중앙 정렬, 테두리)
                        const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
                        for (let C = range.s.c; C <= range.e.c; ++C) {
                            const cellAddress = XLSX.utils.encode_cell({ r: 0, c: C });
                            if (ws[cellAddress]) {
                                ws[cellAddress].s = {
                                    fill: { fgColor: { rgb: '21262D' } },
                                    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
                                    alignment: { horizontal: 'center', vertical: 'center' },
                                    border: {
                                        top: { style: 'thin', color: { rgb: '444C56' } },
                                        bottom: { style: 'thin', color: { rgb: '444C56' } },
                                        left: { style: 'thin', color: { rgb: '444C56' } },
                                        right: { style: 'thin', color: { rgb: '444C56' } }
                                    }
                                };
                            }
                        }

                        XLSX.utils.book_append_sheet(wb, ws, name);
                    });

                    const fileName = `SORT_드릴다운_${model}_${workType}_세부구분1_2_3_${modeLabel}_${new Date().toISOString().slice(0, 10)}.xlsx`;
                    XLSX.writeFile(wb, fileName);
                    logActionToServer('EXPORT_EXCEL', `정렬/통계 드릴다운 다중시트 엑셀 (${fileName})`);
                } else {
                    // XLSX 미지원 환경 대비 폴백 CSV
                    let csvContent = '\uFEFF';
                    const data1 = buildSheetData('d1', '세부구분 1');
                    data1.forEach(row => {
                        csvContent += row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',') + '\n';
                    });
                    const fileName = `SORT_드릴다운_${model}_${workType}_Level1_${modeLabel}_${new Date().toISOString().slice(0, 10)}.csv`;
                    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = fileName;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    logActionToServer('EXPORT_CSV', `정렬/통계 드릴다운 차트 CSV (${fileName})`);
                }
            };
        }

        // 카테고리 정렬 (건수 많은 순 내림차순, 선택된 사업장의 데이터 기준)
        const sortedCategories = Object.keys(currentDataObj).map(cat => {
            let total = 0;
            currentSitesArray.forEach(site => {
                if (!isMatchSite(site)) return;
                total += (currentDataObj[cat][site] || 0);
            });
            return { cat, total };
        }).filter(item => item.total > 0).sort((a, b) => {
            if (b.total !== a.total) return b.total - a.total;
            return (a.cat || '').localeCompare(b.cat || '');
        });

        container.innerHTML = '';
        sortedCategories.forEach(({ cat, total }) => {
            const groupDiv = document.createElement('div');
            groupDiv.className = 'sort-bar-group type-group';
            groupDiv.style.cursor = level < 3 ? 'pointer' : 'default';

            const trackDiv = document.createElement('div');
            trackDiv.className = 'bar-track';
            let totalInGroup = 0;

            // [변경] 항목마다 건수가 많은 막대부터 표시 (같으면 사업장 순서)
            const sitesByCount = [...currentSitesArray].sort((a, b) =>
                ((currentDataObj[cat][b] || 0) - (currentDataObj[cat][a] || 0)) || (currentSitesArray.indexOf(a) - currentSitesArray.indexOf(b)));
            sitesByCount.forEach(site => {
                if (!isMatchSite(site)) return;
                const count = currentDataObj[cat][site] || 0;
                if (count > 0) {
                    totalInGroup++;
                    const heightPct = (count / yAxisMax) * 100;
                    const bgStyle = siteColorMap[site];
                    const barWrapper = document.createElement('div');
                    barWrapper.className = 'multi-bar-wrapper';
                    barWrapper.title = `${escapeHtml(site)}: ${count}건` + (level < 3 ? `\n(클릭 시 세부구분 ${level + 1} 보기)` : '');
                    barWrapper.innerHTML = `<div class="bar-value">${count}</div><div class="bar" style="height: ${heightPct}%; background: ${bgStyle};"></div>`;
                    trackDiv.appendChild(barWrapper);
                }
            });

            // [수정] X축 라벨 아래 세부2, 세부3 표시 삭제하고 깔끔한 카테고리 명칭만 표출
            const labelDiv = document.createElement('div');
            labelDiv.className = 'bar-label';
            labelDiv.style.textAlign = 'right';
            labelDiv.innerHTML = `<div style="color: var(--c-text); font-weight: 500;">${escapeHtml(cat)}</div>`;
            labelDiv.title = `${cat} (총 ${total}건)` + (level < 3 ? ` - 클릭 시 세부구분 ${level + 1} 보기` : '');
            groupDiv.appendChild(trackDiv);
            groupDiv.appendChild(labelDiv);

            // 다음 단계로 드릴다운 클릭 이벤트 연결
            if (level === 1) {
                groupDiv.onclick = () => openDrilldownChart(model, workType, 2, cat, null, false);
            } else if (level === 2) {
                if (isGlobalMode) {
                    groupDiv.onclick = () => openDrilldownChart(model, workType, 3, null, cat, false);
                } else {
                    groupDiv.onclick = () => openDrilldownChart(model, workType, 3, d1, cat, false);
                }
            }

            if (totalInGroup > 0) {
                const computedMinWidth = Math.max(36, totalInGroup * 20);
                groupDiv.style.minWidth = computedMinWidth + 'px';
                container.appendChild(groupDiv);
            }
        });
    };

    if (!window.chartRenderers) window.chartRenderers = [];
    window.chartRenderers.push(renderDrilldownChart);
}

/* ==========================================================================
   6. 데이터 내보내기 및 헬퍼 (Export & Helpers)
   ========================================================================== */
// [추가] 작업 이력의 메모 + 증상/원인/조치사항을 한 칸에 줄바꿈 형식으로 합침
// - 증상/원인/조치사항 중 하나라도 있으면 " >증상 : ...\n >원인 : ...\n >조치사항 : ..." 형식
// - 내용(memo)도 함께 있으면 내용을 위에 두고 한 줄 띄움
function buildSortMemoText(item) {
    const it = item || {};
    const memo = String(it.memo || '').trim();
    const secs = [['symptom', '증상'], ['cause', '원인'], ['action', '조치사항']];
    const hasParts = secs.some(([k]) => String(it[k] || '').trim());
    if (!hasParts) return memo;
    const partsText = secs.map(([k, label]) => ` >${label} : ${String(it[k] || '').trim()}`).join('\n');
    return memo ? `${memo}\n\n${partsText}` : partsText;
}

// [추가] .xlsx 저장 시 '텍스트' 서식(@, 49번) 셀에 숨은 작은따옴표(quotePrefix)를 붙여 다운로드
//  - 엑셀에서 직접 ' 를 입력한 것과 같음: 셀에는 안 보이고 수식 입력줄에만 보임
//  - 라이브러리가 quotePrefix 를 지원하지 않아, 만든 파일의 xl/styles.xml 을 직접 고침
//  - 고치다 실패하면 원래 방식대로 저장
function writeXlsxQuotePrefix(wb, fileName) {
    try {
        const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const zip = XLSX.CFB.read(new Uint8Array(out), { type: 'array' });
        const idx = zip.FullPaths.findIndex(p => /\/xl\/styles\.xml$/.test(p));
        if (idx < 0) throw new Error('styles.xml 없음');
        const ent = zip.FileIndex[idx];
        const xml = new TextDecoder().decode(ent.content)
            .replace(/<xf ([^>]*?numFmtId="49"[^>]*?)(\/?)>/g, (m, attrs, close) => `<xf ${attrs} quotePrefix="1"${close}>`);
        ent.content = new TextEncoder().encode(xml);
        ent.size = ent.content.length;
        const data = XLSX.CFB.write(zip, { fileType: 'zip', type: 'array', compression: true });
        const blob = new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
        console.warn('quotePrefix 적용 실패, 기본 저장으로 진행:', e);
        XLSX.writeFile(wb, fileName);
    }
}

// [6.1] 검색된 결과를 Excel 파일 양식으로 변환 및 다운로드 추출 (진짜 셀 병합 적용)
function exportSortResultsToCSV(results) {
    if (typeof XLSX === 'undefined') {
        alert('엑셀 라이브러리(SheetJS)가 아직 로드되지 않았습니다. 잠시 후 다시 시도해주세요.');
        return;
    }

    const wb = XLSX.utils.book_new();
    const ws_data = [];

    // [추가] '-'로 시작하는 내용(단독 '-' 제외)은 엑셀이 수식으로 인식하지 않게 처리
    //  - .xlsx: 셀에는 ' 가 보이지 않는 숨은 작은따옴표(엑셀 quotePrefix) 적용
    //  - .csv : 서식을 담을 수 없어 글자 앞에 ' 를 붙임
    const isLeadingDash = (v) => typeof v === 'string' && v.startsWith('-') && v !== '-';
    const quoteLeadingDash = (v) => (v == null) ? '' : String(v);

    // 헤더 정의
    ws_data.push([
        '날짜', '사업장 구분', '사업장', '건물명', '모델명',
        'Serial No', '고객사 장비명', '구분', '세부구분 1', '세부구분 2', '세부구분 3',
        '물품상세구분', '작업내용', '비용처리', '작업자', '공수', '상세메모'
    ]);

    const adminItems = JSON.parse(localStorage.getItem('admin_items')) || [];
    const merges = [];
    let startRow = 1; // 헤더가 0번째 행이므로 데이터 시작은 1번째 행

    results.forEach(row => {
        let dt1 = '';
        let dt2 = '';
        let dt3 = '';
        if (row.detailType && row.detailType.includes(' > ')) {
            const parts = row.detailType.split(' > ');
            dt1 = parts[0].trim();
            dt2 = parts[1] ? parts[1].trim() : '-';
            dt3 = parts[2] ? parts[2].trim() : '-';
        } else {
            dt1 = row.detailType || '';
            dt2 = '-';
            dt3 = '-';
        }
        if (row.detailType3 && row.detailType3 !== '미지정') {
            dt3 = row.detailType3;
        } else if (row.detailType3 === '미지정' && (dt3 === '' || dt3 === '-')) {
            dt3 = '미지정';
        }

        const rawContent = row.content || '';
        const itemsList = window.splitSafetyContent(rawContent);
        const itemCount = itemsList.length > 0 ? itemsList.length : 1;

        for (let i = 0; i < itemCount; i++) {
            let itemWork = '-';

            if (itemsList.length > 0) {
                const item = itemsList[i];
                let cleanItem = item.replace(/^\[[^\]]+\]\s*/g, '').trim();
                let costTag = '';
                const costMatch = item.match(/^\[([^\]]+)\]/);
                if (costMatch) costTag = `[${costMatch[1]}] `;

                let kwLabel = '';
                let purePart = cleanItem;

                if (cleanItem.includes(' - ')) {
                    const parts = cleanItem.split(' - ');
                    kwLabel = parts[0].trim();
                    purePart = parts.slice(1).join(' - ').trim();
                } else {
                    const defaultKeywords = ["현장 이슈", "PC 이상", "작업자 실수", "통신 이상", "용액 용자 이상", "파트 이상 교체", "파트 이상 수리", "프로그램 이상", "단순조치", "기타"];
                    if (defaultKeywords.includes(cleanItem)) {
                        kwLabel = cleanItem;
                        purePart = '';
                    }
                }

                if (row.type === '비정기' && kwLabel && (dt3 === '-' || !dt3 || dt3 === '미지정')) {
                    dt3 = kwLabel;
                }

                let displayPart = purePart;
                if (purePart) {
                    let specStr = '';
                    const specMatch = purePart.match(/\s*\[(.*?)\]$/);
                    if (specMatch) {
                        specStr = specMatch[0];
                        purePart = purePart.replace(specMatch[0], '').trim();
                    }

                    const matchItem = adminItems.find(ai => (ai.part || '').trim().toLowerCase() === purePart.toLowerCase() || (ai.code || '').trim().toLowerCase() === purePart.toLowerCase());
                    if (matchItem && matchItem.code) {
                        displayPart = `${matchItem.code}${specStr}`;
                    } else {
                        displayPart = `${purePart}${specStr}`;
                    }
                }

                itemWork = displayPart ? `${costTag}${displayPart}`.trim() : (kwLabel && row.type !== '비정기' ? `${costTag}${kwLabel}` : '-');
            }

            // AOA 데이터 빌드 (첫 번째 품목 셀에만 정보 제공하고 병합시킴)
            ws_data.push([
                i === 0 ? row.date : '',
                i === 0 ? row.siteGroup : '',
                i === 0 ? row.site : '',
                i === 0 ? row.building : '',
                i === 0 ? row.modelName : '',
                i === 0 ? row.serial : '',
                i === 0 ? row.custName : '',
                i === 0 ? row.type : '',
                i === 0 ? dt1 : '',
                i === 0 ? dt2 : '',
                i === 0 ? dt3 : '',
                i === 0 ? row.itemDetailType : '',
                quoteLeadingDash(itemWork),
                i === 0 ? row.costType : '',
                i === 0 ? row.worker : '',
                i === 0 ? row.md : '',
                i === 0 ? quoteLeadingDash(row.memo) : ''
            ]);
        }

        // 품목이 2개 이상일 때 병합 조건 생성
        if (itemCount > 1) {
            const endRow = startRow + itemCount - 1;
            // 0~11열 병합 (날짜부터 물품상세구분까지)
            for (let c = 0; c <= 11; c++) {
                merges.push({ s: { r: startRow, c: c }, e: { r: endRow, c: c } });
            }
            // 13~16열 병합 (비용처리부터 상세메모까지)
            for (let c = 13; c <= 16; c++) {
                merges.push({ s: { r: startRow, c: c }, e: { r: endRow, c: c } });
            }
        }

        startRow += itemCount;
    });

    const ws = XLSX.utils.aoa_to_sheet(ws_data);
    ws['!merges'] = merges;

    // [추가] 셀 스타일링: 수직/수평 가운데 맞춤 및 헤더 강조 적용
    for (let ref in ws) {
        if (ref[0] === '!') continue;
        const cell = ws[ref];
        if (!cell) continue;

        if (!cell.s) cell.s = {};

        // 수직/수평 가운데 맞춤 및 텍스트 자동 줄바꿈 지정
        // 헤더 행 스타일링 (폰트 볼드, 연한 회색 배경, 하단 굵은 실선 테두리)
        const rowNum = parseInt(ref.replace(/[^0-9]/g, ''));
        // [수정] 상세메모 열(Q, index 16)은 여러 줄(증상/원인/조치사항)이라 본문만 왼쪽 정렬
        const isMemoBody = rowNum > 1 && ref.replace(/[0-9]/g, '') === 'Q';
        cell.s.alignment = {
            vertical: 'center',
            horizontal: isMemoBody ? 'left' : 'center',
            wrapText: true
        };

        if (rowNum === 1) {
            cell.s.font = { bold: true, name: '맑은 고딕', sz: 10 };
            cell.s.fill = { fgColor: { rgb: "EAEAEA" } };
            cell.s.border = {
                bottom: { style: 'medium', color: { rgb: "000000" } }
            };
        } else {
            cell.s.font = { name: '맑은 고딕', sz: 10 };
            // [추가] 작업내용(M)·상세메모(Q)가 '-'로 시작하면 '텍스트' 서식 지정
            // (다운로드 때 이 서식의 셀에 숨은 작은따옴표를 붙임 → writeXlsxQuotePrefix)
            const colName = ref.replace(/[0-9]/g, '');
            if ((colName === 'M' || colName === 'Q') && isLeadingDash(cell.v)) cell.s.numFmt = '@';
        }
    }

    // 셀 너비 자동 세팅 (작업내용 index 12는 285px, 작업자 index 14는 150px, 상세메모 index 16은 565px 고정, 나머지는 자동 맞춤)
    const colWidths = ws_data[0].map((_, colIdx) => {
        if (colIdx === 12) {
            return { wpx: 285 };
        }
        if (colIdx === 14) {
            return { wpx: 150 };
        }
        if (colIdx === 16) {
            return { wpx: 565 };
        }
        let maxLen = 10;
        ws_data.forEach(row => {
            const val = String(row[colIdx] || '');
            const len = val.replace(/[^\x00-\xff]/g, 'xx').length; // 한글 가중치 반영
            if (len > maxLen) maxLen = len;
        });
        return { wch: maxLen + 2 };
    });
    ws['!cols'] = colWidths;

    // 첫 줄(헤더 행)에 자동 필터 지정 (A1부터 Q열 끝까지)
    ws['!autofilter'] = { ref: `A1:Q${ws_data.length}` };

    // 다운로드 형식 선택 분기 (확인: XLSX, 취소: CSV)
    const isXlsx = confirm("다운로드받을 파일 형식을 선택하세요.\n\n[확인] : 엑셀 파일 (.xlsx)\n[취소] : 순수 텍스트 파일 (.csv)");

    if (isXlsx) {
        XLSX.utils.book_append_sheet(wb, ws, '작업조회결과');
        writeXlsxQuotePrefix(wb, `SORT_작업조회결과_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } else {
        // [추가] CSV는 서식이 없으므로 '-'로 시작하는 작업내용·상세메모 앞에 ' 를 붙임
        for (let ref in ws) {
            if (ref[0] === '!') continue;
            const colName = ref.replace(/[0-9]/g, '');
            if ((colName === 'M' || colName === 'Q') && isLeadingDash(ws[ref].v)) {
                ws[ref].v = `'${ws[ref].v}`;
                delete ws[ref].w;
            }
        }
        // UTF-8 BOM(\ufeff)을 더해 엑셀 및 일반 텍스트 편집기에서 한글 깨짐을 방지하는 CSV 문자열 생성
        const csvContent = XLSX.utils.sheet_to_csv(ws);
        const blob = new Blob(["\ufeff" + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", `SORT_작업조회결과_${new Date().toISOString().slice(0, 10)}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    // [보안 감사 로그] Excel 내보내기 활동 로그 기록
    logActionToServer('EXPORT_CSV', '정렬/통계 작업조회결과 Excel 다운로드(셀 병합)');
}


// [6.2] 보안: XSS 공격 방지용 HTML 텍스트 이스케이프 헬퍼
function escapeHtml(text) {
    if (!text) return text;
    return String(text).replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// [추가] 장비 작업 이력 팝업 모달 열기
function openSortHistoryModal(site, equip) {
    // [추가] 최근 기간 밖 이력도 보이도록 그 장비 전체 이력을 먼저 받음
    if (typeof window.isEquipHistoryComplete === 'function' && !window.isEquipHistoryComplete(site, equip)) {
        window.ensureEquipmentHistory(site, equip).then(() => openSortHistoryModal(site, equip));
        return;
    }
    const modal = document.getElementById('sort-history-modal');
    if (!modal) return;

    const titleEl = document.getElementById('sort-history-title');
    const tbody = document.getElementById('sort-history-tbody');

    // 장비명 표시 문자열 구성
    const parts = equip.split('::');
    const rawName = parts[0];
    const serial = parts.length > 1 ? parts[1] : '';
    const equipmentModels = JSON.parse(localStorage.getItem('equipment_models')) || [];
    const matchedModel = equipmentModels.find(m => m.name === rawName || m.abbr === rawName);
    const equipName = (matchedModel && matchedModel.abbr) ? matchedModel.abbr : rawName;

    const detailData = JSON.parse(localStorage.getItem(`details_${site}_${equip}`)) || {};
    const custName = (detailData.setup && detailData.setup.custEquipName) ? detailData.setup.custEquipName : '';

    let displayStr = `${site} > ${equipName}`;
    if (custName) displayStr += ` [${custName}]`;
    else if (serial) displayStr += ` (${serial})`;

    if (titleEl) titleEl.textContent = `${displayStr} 작업 이력`;

    // 이력 데이터 통합 (완료된 로그 + 예정된 유지관리)
    const logs = detailData.logs || [];
    const maints = detailData.maint || [];
    let allHistory = [];

    logs.forEach(l => {
        if (l.detailType !== '일정변경') {
            allHistory.push({ ...l, isCompleted: true, status: '완료' });
        }
    });


    // [추가] 팝업에서도 동일 장비, 동일 일자, 동일 구분의 작업을 하나로 병합
    const groupedHistory = new Map();
    allHistory.forEach(item => {
        const detailStr = item.detailType || '';
        const detailStr2 = item.detailType2 || '';
        const groupKey = `${item.date}_${item.status}_${item.type}_${detailStr}_${detailStr2}`;

        if (!groupedHistory.has(groupKey)) {
            groupedHistory.set(groupKey, { ...item });
        } else {
            const existing = groupedHistory.get(groupKey);
            const existingContents = (existing.content || '').split(',').map(s => s.trim()).filter(Boolean);
            const newContents = (item.content || '').split(',').map(s => s.trim()).filter(Boolean);
            newContents.forEach(c => {
                if (!existingContents.includes(c)) existingContents.push(c);
            });
            existing.content = existingContents.join(', ');

            const existingWorkers = (existing.worker || '').split(',').map(s => s.trim()).filter(Boolean);
            const newWorkers = (item.worker || '').split(',').map(s => s.trim()).filter(Boolean);
            newWorkers.forEach(w => {
                if (!existingWorkers.includes(w)) existingWorkers.push(w);
            });
            existing.worker = existingWorkers.join(', ');

            const md1 = parseFloat(existing.md) || 0;
            const md2 = parseFloat(item.md) || 0;
            existing.md = Math.max(md1, md2).toString();

            const itemCost = item.costType || item.itemCost || '유상';
            const existCost = existing.costType || existing.itemCost || '유상';
            if (itemCost !== existCost) {
                const existingCosts = existCost.split(',').map(s => s.trim());
                if (!existingCosts.includes(itemCost)) {
                    existingCosts.push(itemCost);
                    existing.costType = existingCosts.join(', ');
                    existing.itemCost = existing.costType; // 하위 호환성
                }
            }
        }
    });
    allHistory = Array.from(groupedHistory.values());

    // 날짜 내림차순 정렬
    allHistory.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateB !== dateA) return dateB.localeCompare(dateA);
        return 0;
    });

    tbody.innerHTML = '';
    if (allHistory.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="list-empty-msg" style="text-align: center; padding: 30px;">작업 이력이 없습니다.</td></tr>';
    } else {
        allHistory.forEach(item => {
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            tr.className = 'sort-result-row';

            const badgeClass = item.type ? item.type.replace(/\s/g, '') : 'default';
            const statusClass = item.status === '완료' ? 'status-complete' : 'status-pending';

            let dt = item.detailType || '-';
            if (item.detailType2) dt += ` > ${item.detailType2}`;

            // 비용 태그 및 내용 정제
            let content = item.content || '-';
            let costType = item.costType || item.itemCost || '유상';

            const costMatch = content.match(/^\[(.*?)\] (.*)$/);
            if (costMatch) {
                costType = costMatch[1];
                content = costMatch[2];
            }
            content = content.replace(/\[(?:유상|무상[^\]]*|기타)\]\s*/g, '').trim();
            content = content.replace(/\s*-\s*(?=,|$)/g, '').trim();

            let displayContent = content;
            const itemsList = content.split(',').map(s => s.trim()).filter(Boolean);
            if (itemsList.length > 1) {
                displayContent = `${itemsList[0]} 외 ${itemsList.length - 1}개`;
            } else if (itemsList.length === 1) {
                displayContent = itemsList[0];
            }

            tr.innerHTML = `
                <td style="text-align: center;">${item.date || '-'}</td>
                <td style="text-align: center;"><span class="badge ${badgeClass} sort-badge">${escapeHtml(item.type || '-')}</span></td>
                <td class="text-left pl-10" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px;" title="${escapeHtml(dt)}">${escapeHtml(dt)}</td>
                <td class="text-left pl-10" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px;" title="${escapeHtml(content)}">${escapeHtml(displayContent)}</td>
            `;

            // 마우스 호버 효과
            tr.addEventListener('mouseenter', () => { tr.style.backgroundColor = 'var(--c-surface-2)'; });
            tr.addEventListener('mouseleave', () => { tr.style.backgroundColor = ''; });

            tr.onclick = () => {
                openSortDetailModal(displayStr, item, content, costType);
            };

            tbody.appendChild(tr);
        });
    }

    modal.style.display = 'flex';
}

// [추가] 작업 상세 내용 팝업 모달 열기
function openSortDetailModal(equipDisplay, item, cleanContent, costType) {
    const modal = document.getElementById('sort-detail-modal');
    if (!modal) return;

    document.getElementById('sort-detail-equip').value = equipDisplay;
    document.getElementById('sort-detail-date').value = item.date || '-';

    let typeStr = item.type || '-';
    if (item.detailType) typeStr += ` > ${item.detailType}`;
    if (item.detailType2) typeStr += ` > ${item.detailType2}`;

    document.getElementById('sort-detail-type').value = typeStr;
    document.getElementById('sort-detail-content').value = cleanContent || '-';
    document.getElementById('sort-detail-cost').value = costType || '-';
    document.getElementById('sort-detail-worker').value = item.worker || '-';
    document.getElementById('sort-detail-md').value = item.md || '0';
    document.getElementById('sort-detail-memo').value = item.memo || '작성된 메모가 없습니다.';

    modal.style.display = 'flex';
}

// [추가] 정렬(검색) 페이지 외부 실시간 갱신 함수 및 검색 함수 전역 노출
window.performSortSearch = performSortSearch;
window.refreshSortPage = function () {
    try {
        if (window.isSortPageRestoring) return;
        const typeSelect = document.getElementById('sort-type-select');
        if (!typeSelect) return;
        const types = getMultiValues('sort-type-select');
        updateSortDetailTypeSelect(types);
    } catch (refreshErr) {
        console.error('refreshSortPage error:', refreshErr);
    }
};

/* ==============================================================================
   [추가] SORT 검색 데이터 기반 Report 모달 생성 및 렌더링 로직 (100% 무료 로컬 DB 연산)
   ============================================================================== */
let sortReportChart1Instance = null;
let sortReportChart2Instance = null;
let currentSortReportMarkdown = '';

function openSortReportModal() {
    const results = window.currentSortResults || [];
    if (!results || results.length === 0) {
        alert('출력할 검색 결과 데이터가 없습니다. 먼저 "검색 및 정렬"을 실행해주세요.');
        return;
    }

    const modal = document.getElementById('sort-report-modal');
    if (!modal) return;

    // 1. 필터 조건 요약 바 렌더링
    renderSortReportFilterSummary();

    // 2. 통계 집계
    const totalCount = results.length;
    const typeCounts = {};
    const modelCounts = {};
    const siteCounts = {};
    const detailCounts = {};
    const workerCounts = {};
    const monthlyCounts = {};
    let totalMd = 0.0;
    let costPaidCount = 0;

    results.forEach(r => {
        // 작업 구분
        const t = r.type || '기타';
        typeCounts[t] = (typeCounts[t] || 0) + 1;

        // 모델
        const m = r.model || '기타';
        modelCounts[m] = (modelCounts[m] || 0) + 1;

        // 사업장
        const s = r.site || '기타';
        siteCounts[s] = (siteCounts[s] || 0) + 1;

        // 세부구분
        const d = r.detail_type || r.detail_type2 || r.detailType || '일반';
        detailCounts[d] = (detailCounts[d] || 0) + 1;

        // 작업자
        const w = (r.worker || '').trim();
        if (w) {
            w.split(/[,/&+\s]+/).forEach(singleW => {
                const sw = singleW.trim();
                if (sw.length >= 2) {
                    workerCounts[sw] = (workerCounts[sw] || 0) + 1;
                }
            });
        }

        // 공수
        if (r.md) {
            const mdVal = parseFloat(r.md);
            if (!isNaN(mdVal)) totalMd += mdVal;
        }

        // 비용
        if (r.costType && r.costType.includes('유상')) {
            costPaidCount++;
        }

        // 기간(월) 집계
        const dStr = (r.date || '').trim();
        const mMatch = dStr.match(/(\d{4})[-./](\d{1,2})/);
        if (mMatch) {
            const ym = `${mMatch[1]}-${String(mMatch[2]).padStart(2, '0')}`;
            if (!monthlyCounts[ym]) monthlyCounts[ym] = { total: 0, irregular: 0 };
            monthlyCounts[ym].total++;
            if (r.type === '비정기') monthlyCounts[ym].irregular++;
        }
    });

    const irregularCnt = typeCounts['비정기'] || 0;
    const regularCnt = typeCounts['정기'] || 0;
    const irregularRatio = totalCount > 0 ? ((irregularCnt / totalCount) * 100).toFixed(1) + '%' : '0%';

    const topModel = Object.keys(modelCounts).length > 0 ? Object.entries(modelCounts).sort((a,b)=>b[1]-a[1])[0] : ['-', 0];
    const topDetail = Object.keys(detailCounts).length > 0 ? Object.entries(detailCounts).sort((a,b)=>b[1]-a[1])[0] : ['일반', 0];

    // 3. 6대 KPI 카드 렌더링
    const kpiGrid = document.getElementById('sort-report-kpi-grid');
    if (kpiGrid) {
        kpiGrid.innerHTML = `
            <div class="sort-report-kpi-card kpi-blue">
                <div class="sort-report-kpi-label">검색 총 이력</div>
                <div class="sort-report-kpi-value">${totalCount}건</div>
                <div class="sort-report-kpi-desc">필터 조건 매칭</div>
            </div>
            <div class="sort-report-kpi-card kpi-orange">
                <div class="sort-report-kpi-label">비정기 / 트러블</div>
                <div class="sort-report-kpi-value">${irregularRatio}</div>
                <div class="sort-report-kpi-desc">비정기 ${irregularCnt}건 / 정기 ${regularCnt}건</div>
            </div>
            <div class="sort-report-kpi-card kpi-purple">
                <div class="sort-report-kpi-label">최다 발생 모델</div>
                <div class="sort-report-kpi-value">${escapeHtml(topModel[0])}</div>
                <div class="sort-report-kpi-desc">총 ${topModel[1]}건 집중</div>
            </div>
            <div class="sort-report-kpi-card kpi-green">
                <div class="sort-report-kpi-label">투입 엔지니어</div>
                <div class="sort-report-kpi-value">${Object.keys(workerCounts).length}명</div>
                <div class="sort-report-kpi-desc">누적 ${totalMd.toFixed(1)} MD 투입</div>
            </div>
            <div class="sort-report-kpi-card kpi-blue">
                <div class="sort-report-kpi-label">최빈 세부 작업</div>
                <div class="sort-report-kpi-value">${escapeHtml(topDetail[0].slice(0, 10))}</div>
                <div class="sort-report-kpi-desc">빈도 ${topDetail[1]}건 기록</div>
            </div>
            <div class="sort-report-kpi-card kpi-purple">
                <div class="sort-report-kpi-label">비용 유상 점유</div>
                <div class="sort-report-kpi-value">${totalCount > 0 ? ((costPaidCount/totalCount)*100).toFixed(1) : 0}%</div>
                <div class="sort-report-kpi-desc">유상 처리 ${costPaidCount}건</div>
            </div>
        `;
    }

    // 4. Chart.js 차트 렌더링
    renderSortReportCharts(monthlyCounts, typeCounts);

    // 5. 브리핑 마크다운 생성 & 렌더링
    const markdown = generateSortReportMarkdown(totalCount, irregularCnt, regularCnt, irregularRatio, topModel, topDetail, workerCounts, totalMd, costPaidCount);
    currentSortReportMarkdown = markdown;
    const mdEl = document.getElementById('sort-report-markdown');
    if (mdEl) {
        mdEl.innerHTML = parseSortMarkdownToHtml(markdown);
    }

    // 6. 상위 랭킹 렌더링
    renderSortReportRankings(detailCounts, workerCounts, totalCount);

    // 모달 표시
    modal.style.display = 'flex';
}

function renderSortReportFilterSummary() {
    const container = document.getElementById('sort-report-filter-summary');
    if (!container) return;

    const periodType = document.getElementById('sort-period-type') ? document.getElementById('sort-period-type').value : '';
    let periodText = '전체 기간';
    if (periodType === 'month') {
        const mVal = document.getElementById('sort-month-input') ? document.getElementById('sort-month-input').value : '';
        if (mVal) periodText = `${mVal} (월간)`;
    } else if (periodType === 'year') {
        const yVal = document.getElementById('sort-year-input') ? document.getElementById('sort-year-input').value : '';
        if (yVal) periodText = `${yVal}년 (연간)`;
    } else if (periodType === 'custom') {
        const sVal = document.getElementById('sort-start-date') ? document.getElementById('sort-start-date').value : '';
        const eVal = document.getElementById('sort-end-date') ? document.getElementById('sort-end-date').value : '';
        if (sVal || eVal) periodText = `${sVal || '~'} ~ ${eVal || '~'}`;
    }

    const sites = getMultiValues('sort-site-select');
    const models = getMultiValues('sort-model-select');
    const kwInput = document.getElementById('sort-keyword');
    const kw = kwInput ? kwInput.value.trim() : '';

    container.innerHTML = `
        <span class="sort-report-filter-tag">📅 기간: <strong>${escapeHtml(periodText)}</strong></span>
        <span class="sort-report-filter-tag">🏢 사업장: <strong>${sites.length > 0 ? escapeHtml(sites.join(', ')) : '전체 사업장'}</strong></span>
        <span class="sort-report-filter-tag">⚙️ 모델: <strong>${models.length > 0 ? escapeHtml(models.join(', ')) : '전체 모델'}</strong></span>
        ${kw ? `<span class="sort-report-filter-tag">🔍 검색어: <strong>${escapeHtml(kw)}</strong></span>` : ''}
        <span class="sort-report-filter-tag" style="margin-left: auto;">총 <strong>${(window.currentSortResults || []).length}건</strong> 추출</span>
    `;
}

function renderSortReportCharts(monthlyCounts, typeCounts) {
    if (typeof Chart === 'undefined') return;

    Chart.defaults.color = '#8b949e';
    Chart.defaults.borderColor = '#21262d';

    // 1. 기간별 추이 차트
    const canvas1 = document.getElementById('sort-report-canvas-1');
    if (canvas1) {
        if (sortReportChart1Instance) sortReportChart1Instance.destroy();

        const sortedYm = Object.keys(monthlyCounts).sort().slice(-8);
        const ctx1 = canvas1.getContext('2d');
        sortReportChart1Instance = new Chart(ctx1, {
            type: 'bar',
            data: {
                labels: sortedYm,
                datasets: [
                    {
                        label: '전체 작업',
                        data: sortedYm.map(ym => monthlyCounts[ym].total),
                        backgroundColor: 'rgba(88, 166, 255, 0.75)',
                        borderColor: '#58a6ff',
                        borderWidth: 1.5,
                        borderRadius: 4
                    },
                    {
                        label: '비정기 트러블',
                        data: sortedYm.map(ym => monthlyCounts[ym].irregular),
                        backgroundColor: 'rgba(248, 81, 73, 0.85)',
                        borderColor: '#f85149',
                        borderWidth: 1.5,
                        borderRadius: 4
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top', labels: { color: '#c9d1d9', font: { size: 10 }, boxWidth: 10 } }
                },
                scales: {
                    y: { beginAtZero: true, ticks: { precision: 0, color: '#8b949e' }, grid: { color: 'rgba(48, 54, 61, 0.5)' } },
                    x: { ticks: { color: '#8b949e', font: { size: 10 } }, grid: { display: false } }
                }
            }
        });
    }

    // 2. 작업 유형별 점유율 도넛 차트
    const canvas2 = document.getElementById('sort-report-canvas-2');
    if (canvas2) {
        if (sortReportChart2Instance) sortReportChart2Instance.destroy();

        const sortedTypes = Object.entries(typeCounts).sort((a,b)=>b[1]-a[1]);
        const modernColors = ['#58a6ff', '#3fb950', '#bc8cff', '#f0883e', '#f85149', '#d29922'];
        const ctx2 = canvas2.getContext('2d');
        sortReportChart2Instance = new Chart(ctx2, {
            type: 'doughnut',
            data: {
                labels: sortedTypes.map(x => x[0]),
                datasets: [{
                    data: sortedTypes.map(x => x[1]),
                    backgroundColor: modernColors.slice(0, sortedTypes.length),
                    borderColor: '#161b22',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'right', labels: { color: '#c9d1d9', font: { size: 10 }, boxWidth: 10, padding: 6 } }
                },
                cutout: '60%'
            }
        });
    }
}

function generateSortReportMarkdown(total, irregular, regular, irregularRatio, topModel, topDetail, workerCounts, totalMd, costPaid) {
    return `## 📊 1. SORT 검색 데이터 운영 현황 진단
- **추출 이력 규모**: 현재 설정된 필터 조건에 부합하는 총 **${total}건**의 유지관리/트러블 데이터가 집계되었습니다.
- **작업 유형 비중**: 비정기 트러블은 **${irregular}건(${irregularRatio})**, 정기 점검은 **${regular}건(${total > 0 ? ((regular/total)*100).toFixed(1) : 0}%)**으로 분석되었습니다.
- **최다 빈도 설비군**: **${escapeHtml(topModel[0])}** 모델에서 총 **${topModel[1]}건**의 작업이 발생하여 설비군 중 가장 높은 비중을 차지하고 있습니다.

## 🔍 2. 세부 원인 패턴 및 인력 운용 분석
- **최빈 세부 작업/원인**: **[${escapeHtml(topDetail[0])}]** 관련 항목이 총 **${topDetail[1]}건** 기록되어 주요 점검 관리 대상으로 확인되었습니다.
- **투입 공수 및 인력**: 총 **${Object.keys(workerCounts).length}명**의 엔지니어가 투입되었으며, 누적 공수는 약 **${totalMd.toFixed(1)} MD**입니다.
- **비용 처리 구분**: 유상 조치 건수는 총 **${costPaid}건(${total > 0 ? ((costPaid/total)*100).toFixed(1) : 0}%)**으로 집계되었습니다.

## 📋 3. 현장 예방 보전 및 권고사항
- **주요 설비 집중 점검**: 작업 빈도가 높은 **${escapeHtml(topModel[0])}** 설비의 **[${escapeHtml(topDetail[0])}]** 계통에 대해 정기 PM 시 사전 전수 점검을 수행하십시오.
- **자재 및 안전재고 관리**: 빈번하게 교체 또는 조치된 세부 계통의 핵심 파트 재고를 사전에 확보하여 설비 다운타임을 최소화하시기 바랍니다.
`;
}

function renderSortReportRankings(detailCounts, workerCounts, totalCount) {
    const detailEl = document.getElementById('sort-report-rank-details');
    if (detailEl) {
        const sortedD = Object.entries(detailCounts).sort((a,b)=>b[1]-a[1]).slice(0, 5);
        if (sortedD.length === 0) {
            detailEl.innerHTML = '<div style="color:var(--c-text-muted); font-size:12px; padding:10px;">데이터 없음</div>';
        } else {
            detailEl.innerHTML = sortedD.map(([name, cnt], idx) => `
                <div class="sort-report-rank-item">
                    <div>
                        <span class="sort-report-rank-badge rank-${idx+1}">${idx+1}</span>
                        <strong>${escapeHtml(name)}</strong>
                    </div>
                    <div>
                        <span style="color: var(--c-blue); font-weight:600;">${cnt}건</span>
                        <span style="color: var(--c-text-muted); font-size:11px; margin-left:4px;">(${totalCount > 0 ? ((cnt/totalCount)*100).toFixed(1) : 0}%)</span>
                    </div>
                </div>
            `).join('');
        }
    }

    const workerEl = document.getElementById('sort-report-rank-workers');
    if (workerEl) {
        const sortedW = Object.entries(workerCounts).sort((a,b)=>b[1]-a[1]).slice(0, 5);
        if (sortedW.length === 0) {
            workerEl.innerHTML = '<div style="color:var(--c-text-muted); font-size:12px; padding:10px;">데이터 없음</div>';
        } else {
            workerEl.innerHTML = sortedW.map(([name, cnt], idx) => `
                <div class="sort-report-rank-item">
                    <div>
                        <span class="sort-report-rank-badge rank-${idx+1}">${idx+1}</span>
                        <strong>${escapeHtml(name)}</strong>
                    </div>
                    <div>
                        <span style="color: var(--c-green); font-weight:600;">${cnt}건</span>
                        <span style="color: var(--c-text-muted); font-size:11px; margin-left:4px;">(${totalCount > 0 ? ((cnt/totalCount)*100).toFixed(1) : 0}%)</span>
                    </div>
                </div>
            `).join('');
        }
    }
}

function parseSortMarkdownToHtml(md) {
    if (!md) return '';
    let out = md;
    out = out.replace(/^### (.*$)/gim, '<h4 style="color:var(--c-text-strong); margin:10px 0 6px;">$1</h4>');
    out = out.replace(/^## (.*$)/gim, '<h3 style="color:var(--c-blue); margin:14px 0 8px; font-size:14px; border-bottom:1px solid var(--c-border); padding-bottom:4px;">$1</h3>');
    out = out.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/^\s*[\-\*]\s+(.*$)/gim, '<li>$1</li>');
    out = out.replace(/(<li>.*<\/li>)/gms, '<ul style="margin:4px 0 10px; padding-left:20px;">$1</ul>');
    out = out.replace(/<\/ul>\s*<ul[^>]*>/g, '');
    return out;
}

function copySortReportText() {
    if (!currentSortReportMarkdown) {
        alert('복사할 리포트 내용이 없습니다.');
        return;
    }
    const textToCopy = `[SORT 데이터 기반 설비 운영 리포트]\n생성시각: ${new Date().toLocaleString()}\n\n` + currentSortReportMarkdown;
    navigator.clipboard.writeText(textToCopy).then(() => {
        alert('SORT 리포트 내용이 클립보드에 복사되었습니다.');
    }).catch(err => {
        alert('클립보드 복사 실패: ' + err);
    });
}