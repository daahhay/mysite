(() => {
  const columns = {
    standard: ['Publication', 'Study overview', 'Key findings', 'Clinical relevance'],
    guidelines: ['Document', 'Organization and year', 'Key recommendations', 'Clinical implications']
  };

  function element(tag, attributes = {}, text = '') {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (text) node.textContent = text;
    return node;
  }

  function enableCitationButtons(root) {
    for (const button of root.querySelectorAll('[data-evidence-copy]')) button.hidden = false;
  }

  enableCitationButtons(document);
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-evidence-copy]');
    if (!button) return;
    const container = button.closest('.evidence-links');
    const status = container.querySelector('.evidence-copy-status');
    const manual = container.querySelector('textarea');
    try {
      await navigator.clipboard.writeText(button.dataset.evidenceCopy);
      status.textContent = status.dataset.copied;
      manual.hidden = true;
    } catch {
      status.textContent = status.dataset.manual;
      manual.value = button.dataset.evidenceCopy;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
  });

  const library = document.querySelector('[data-evidence-library]');
  if (!library) return;

  const configuration = JSON.parse(library.querySelector('[data-evidence-config]').textContent);
  const form = library.querySelector('form');
  const controls = [...form.querySelectorAll('input, select')];
  const query = form.elements.q;
  const sort = form.elements.sort;
  const filters = controls.filter(control => control !== query && control !== sort);
  const loading = library.querySelector('[data-evidence-loading]');
  const results = library.querySelector('[data-evidence-results]');
  const toolbar = library.querySelector('.evidence-result-bar');
  const count = library.querySelector('[data-evidence-count]');
  const activeFilters = library.querySelector('.evidence-facets');
  const actions = library.querySelector('.evidence-result-actions');
  const viewButtons = [...library.querySelectorAll('[data-evidence-view]')];
  let view = 'list';
  const pagination = library.querySelector('.evidence-pagination');
  const pageCount = library.querySelector('[data-evidence-page-count]');
  const previous = pagination.querySelector('[data-evidence-page="-1"]');
  const next = pagination.querySelector('[data-evidence-page="1"]');
  const languageLinks = document.querySelectorAll('[data-evidence-language]');
  const baseIds = [...new Set(configuration.groups.flatMap(group => group.ids))];
  const labels = configuration.labels;
  const normalize = value => String(value || '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  const collapsed = new Set();
  const expandedDetails = new Set();
  let entries = {};
  let currentPage = 1;
  let delay;
  const defaultSort = configuration.curated ? 'curated' : 'newest';
  const columnLabels = columns[configuration.mode];

  function readUrl() {
    const params = new URLSearchParams(location.search);
    for (const control of controls) {
      const key = control.name;
      const value = params.get(key) || '';
      if (control === query) {
        control.value = value;
      } else {
        const exists = [...control.options].some(option => option.value === value);
        control.value = exists ? value : control === sort ? defaultSort : '';
      }
    }
    view = params.get('view') === 'table' ? 'table' : 'list';
    const requested = Number(params.get('page'));
    currentPage = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  }

  function updateUrl() {
    const url = new URL(location.href);
    for (const control of controls) {
      const {name} = control;
      const value = control.value.trim();
      if (value && !(control === sort && value === defaultSort)) {
        url.searchParams.set(name, value);
      } else {
        url.searchParams.delete(name);
      }
    }
    if (view === 'table') url.searchParams.set('view', view);
    else url.searchParams.delete('view');
    if (currentPage > 1) url.searchParams.set('page', currentPage);
    else url.searchParams.delete('page');
    history.replaceState(null, '', url.href);
    for (const link of languageLinks) {
      const alternate = new URL(link.href);
      alternate.search = url.search;
      link.href = alternate.href;
    }
  }

  function orderEntries(ids) {
    if (sort.value === 'curated') return ids;
    return ids.sort((left, right) => {
      const a = entries[left];
      const b = entries[right];
      const byName = a.name.localeCompare(b.name, document.documentElement.lang);
      const byDate = b.date.localeCompare(a.date);
      switch (sort.value) {
        case 'oldest': return -byDate || byName;
        case 'name': return byName || byDate;
        case 'added': return b.added.localeCompare(a.added) || byDate || byName;
        case 'updated': return b.updated.localeCompare(a.updated) || byDate || byName;
        case 'manual': return (a.order ?? Infinity) - (b.order ?? Infinity) || byDate || byName;
        default: return byDate || byName;
      }
    });
  }

  function updateChips() {
    activeFilters.replaceChildren();
    for (const control of [query, ...filters]) {
      if (!control.value.trim()) continue;
      const key = control.closest('label').firstChild.textContent.trim();
      const value = control === query ? control.value.trim() : control.selectedOptions[0].textContent;
      const button = element('button', {type: 'button', 'data-evidence-clear': control.name}, `${key} · ${value} ×`);
      const item = element('li');
      item.append(button);
      activeFilters.append(item);
    }
    activeFilters.hidden = !activeFilters.childElementCount;
    form.querySelector('.evidence-search').classList.toggle('is-filtered', !activeFilters.hidden || sort.value !== defaultSort);
  }

  function topicButton(group, bodyId, hidden) {
    return element('button', {
      type: 'button', 'data-evidence-topic': group.id, 'aria-expanded': String(!hidden),
      'aria-controls': bodyId
    }, group.label);
  }

  function addPublication(groupBody, group, id, index) {
    const item = entries[id];
    const template = document.createElement('template');
    template.innerHTML = configuration.mode === 'guidelines' ? item.guideline_row || item.row : item.row;
    const row = template.content.firstElementChild;
    if (index % 2) row.classList.add('is-striped');

    const detailsId = `evidence-details-${group.id}--${id}`;
    const detailButton = row.querySelector('[data-evidence-detail]');
    const open = expandedDetails.has(detailsId);
    detailButton.hidden = !item.details;
    detailButton.setAttribute('aria-controls', detailsId);
    detailButton.setAttribute('aria-expanded', String(open));
    const details = element('tr', {class: 'evidence-detail', id: detailsId, role: 'row'});
    const cell = element('td', {role: 'cell', colspan: '4'});
    details.hidden = !open;
    if (open) fillDetails(cell, item);
    details.dataset.publicationId = id;
    details.append(cell);
    groupBody.append(row, details);
  }

  function fillDetails(cell, item) {
    if (cell.childElementCount) return;
    cell.innerHTML = item.details;
    enableCitationButtons(cell);
  }

  function renderPublications(visibleIds, chosenTopic, chosenIssue) {
    for (const button of viewButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.evidenceView === view));
    }
    if (!visibleIds.length) {
      const message = baseIds.length ? 'No matching publications.' : 'No publications have been added to this view.';
      results.replaceChildren(element('p', {class: 'evidence-empty'}, labels[message]));
      actions.hidden = true;
      return;
    }
    const issueGroups = configuration.groups.filter(group => !chosenIssue || !group.issue || group.issue === chosenIssue);
    const groups = chosenTopic && issueGroups.some(group => group.topic === chosenTopic)
      ? issueGroups.filter(group => group.topic === chosenTopic)
      : issueGroups;
    const represented = new Set(groups.flatMap(group => group.ids));
    const outstanding = visibleIds.filter(id => !represented.has(id));
    const visibleGroups = outstanding.length
      ? [...groups, {id: '_remaining', tone: 'default', label: labels['Other publications'], ids: outstanding}]
      : groups;
    const populated = [];
    for (const group of visibleGroups) {
      const ids = new Set(group.ids);
      const visible = visibleIds.filter(id => ids.has(id));
      if (visible.length) populated.push({group, visible});
    }
    actions.hidden = view !== 'table' || populated.length < 2;
    if (view === 'list') {
      const lists = populated.map(({group, visible}) => {
        const section = element('section', {class: 'evidence-list'});
        if (group.id !== 'publications') section.append(element('h2', {}, group.label));
        // These are pre-rendered using the same escaped CMS fields as the static first page.
        section.insertAdjacentHTML('beforeend', visible.map(id => entries[id].compact).join(''));
        return section;
      });
      results.replaceChildren(...lists);
      return;
    }
    const table = element('table', {class: 'evidence-table', role: 'table'});
    const layout = element('colgroup');
    const head = element('thead', {role: 'rowgroup'});
    const headRow = element('tr', {role: 'row'});
    for (const column of columnLabels) {
      layout.append(element('col'));
      headRow.append(element('th', {scope: 'col', role: 'columnheader'}, labels[column]));
    }
    head.append(headRow);
    table.append(layout, head);
    for (const {group, visible} of populated) {
      const bodyId = `evidence-topic-${group.id}`;
      const isCollapsed = collapsed.has(group.id);
      const header = element('tbody', {role: 'rowgroup'});
      const heading = element('tr', {class: 'evidence-topic-heading', role: 'row', 'data-tone': group.tone});
      const title = element('th', {colspan: '4', role: 'columnheader'});
      title.append(topicButton(group, bodyId, isCollapsed));
      heading.append(title);
      header.append(heading);
      const body = element('tbody', {id: bodyId, role: 'rowgroup', 'aria-label': group.label});
      body.hidden = isCollapsed;
      visible.forEach((id, index) => addPublication(body, group, id, index));
      table.append(header, body);
    }
    results.replaceChildren(table);
  }

  function render() {
    const terms = normalize(query.value).split(/\s+/).filter(Boolean);
    const matching = orderEntries(baseIds.filter(id =>
      terms.every(term => entries[id].normalized.includes(term)) &&
      filters.every(control => !control.value || entries[id].facets[control.name].includes(control.value))
    ));
    const pages = Math.max(1, Math.ceil(matching.length / configuration.size));
    currentPage = Math.min(currentPage, pages);
    const offset = (currentPage - 1) * configuration.size;
    const activeTopic = form.elements.namedItem('topic')?.value;
    const activeIssue = form.elements.namedItem('issue')?.value;
    renderPublications(matching.slice(offset, offset + configuration.size), activeTopic, activeIssue);
    count.textContent = `${labels.Matches} · ${matching.length}`;
    pageCount.textContent = `${labels.Page} ${currentPage} ${labels.of} ${pages}`;
    pagination.hidden = pages <= 1;
    previous.disabled = currentPage <= 1;
    next.disabled = currentPage >= pages;
    updateChips();
    updateUrl();
  }

  function recheck() {
    currentPage = 1;
    render();
  }

  function setTopic(button, open) {
    button.setAttribute('aria-expanded', String(open));
    document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
    if (open) collapsed.delete(button.dataset.evidenceTopic);
    else collapsed.add(button.dataset.evidenceTopic);
  }

  function setPublication(button) {
    const id = button.getAttribute('aria-controls');
    const row = document.getElementById(id);
    const willOpen = row.hidden;
    row.hidden = !willOpen;
    button.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      expandedDetails.add(id);
      fillDetails(row.firstElementChild, entries[row.dataset.publicationId]);
    } else expandedDetails.delete(id);
  }

  async function activate() {
    loading.hidden = false;
    try {
      const response = await fetch(configuration.source);
      if (!response.ok) throw new Error('Search index unavailable');
      const data = await response.json();
      entries = Object.fromEntries(baseIds.map(id => [id, {...data[id], normalized: normalize(data[id].search)}]));
    } catch {
      loading.textContent = labels['Search is temporarily unavailable. The first page is shown below.'];
      return;
    }
    loading.hidden = true;
    form.querySelector('.evidence-search').hidden = false;
    form.querySelector('.evidence-advanced').hidden = false;
    toolbar.hidden = false;

    form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(delay); recheck(); });
    form.addEventListener('reset', event => {
      event.preventDefault();
      clearTimeout(delay);
      for (const control of controls) control.value = control === sort ? defaultSort : '';
      query.focus();
      recheck();
    });
    query.addEventListener('input', () => {
      clearTimeout(delay);
      delay = setTimeout(recheck, 100);
    });
    form.addEventListener('change', event => {
      if (event.target === query) return;
      clearTimeout(delay);
      recheck();
    });
    library.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-evidence-view')) {
        view = button.dataset.evidenceView;
        render();
      } else if (button.hasAttribute('data-evidence-topic')) {
        setTopic(button, button.getAttribute('aria-expanded') === 'false');
      } else if (button.hasAttribute('data-evidence-expand')) {
        const open = button.dataset.evidenceExpand === 'all';
        for (const group of configuration.groups) {
          if (open) collapsed.delete(group.id);
          else collapsed.add(group.id);
        }
        for (const topic of results.querySelectorAll('[data-evidence-topic]')) setTopic(topic, open);
      } else if (button.hasAttribute('data-evidence-detail')) {
        setPublication(button);
      } else if (button.hasAttribute('data-evidence-clear')) {
        const control = form.elements.namedItem(button.dataset.evidenceClear);
        control.value = '';
        if (control.closest('details:not([open])')) query.focus();
        else control.focus();
        recheck();
      } else if (button.hasAttribute('data-evidence-page')) {
        currentPage += Number(button.dataset.evidencePage);
        render();
        count.tabIndex = -1;
        count.focus();
      }
    });
    addEventListener('popstate', () => { readUrl(); render(); });
    readUrl();
    render();
  }

  activate();
})();
