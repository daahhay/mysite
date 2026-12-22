(() => {
  const search = document.querySelector('#article-search');
  const topic = document.querySelector('#article-topic');
  const tag = document.querySelector('#article-tag');
  const language = document.querySelector('#article-language');
  if (!search || !topic || !tag || !language) return;
  const normalize = value => value.trim().toLocaleLowerCase();
  const cards = [...document.querySelectorAll('.post-card')].map(element => ({
    element,
    topics: JSON.parse(element.dataset.topics || '[]').map(normalize),
    tags: JSON.parse(element.dataset.tags || '[]').map(normalize),
    text: normalize([element.textContent, ...JSON.parse(element.dataset.topics), ...JSON.parse(element.dataset.tags)].join(' '))
  }));
  const count = document.querySelector('#result-count');
  const empty = document.querySelector('#no-results');
  const chips = [...document.querySelectorAll('[data-topic]')];
  const reset = document.querySelector('#clear-filters');
  const more = document.querySelector('#more-filters');
  function filter() {
    const words = normalize(search.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    const shownGroups = new Set();
    for (const card of cards) {
      const group = card.element.dataset.group;
      const matches = !shownGroups.has(group) && (!language.value || card.element.dataset.language === language.value) &&
        words.every(word => card.text.includes(word)) &&
        (!topic.value || card.topics.includes(normalize(topic.value))) &&
        (!tag.value || card.tags.includes(normalize(tag.value)));
      card.element.hidden = !matches;
      if (matches) {shown++; shownGroups.add(group);}
    }
    count.textContent = `${shown} ${shown === 1 ? 'article' : 'articles'}`;
    empty.hidden = shown > 0;
    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.topic === topic.value));
    reset.hidden = !(words.length || topic.value || tag.value || language.value);
    const extra = Number(!!tag.value) + Number(!chips.some(chip => chip.dataset.topic === topic.value));
    more.querySelector('summary').textContent = extra ? 'More filters (' + extra + ')' : 'More filters';
    const url = new URL(location.href);
    for (const [key, value] of [['q', search.value.trim()], ['topic', topic.value], ['tag', tag.value], ['language', language.value]]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, '', url);
  }
  function restore() {
    const params = new URLSearchParams(location.search);
    search.value = params.get('q') || '';
    for (const [select, key] of [[topic, 'topic'], [tag, 'tag'], [language, 'language']]) {
      const requested = params.get(key) || '';
      const found = [...select.options].find(option => normalize(option.value) === normalize(requested));
      // Preserve a removed/renamed label as an explicit no-results filter.
      if (!found && requested) select.add(new Option(requested, requested));
      select.value = found ? found.value : requested;
    }
    filter();
  }
  for (const chip of chips) chip.addEventListener('click', () => {
    topic.value = chip.dataset.topic;
    if (!topic.value) tag.value = '';
    filter();
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey &&
        !event.target.matches('input, select, textarea, [contenteditable]')) {
      event.preventDefault();
      search.focus();
    }
  });
  search.addEventListener('input', filter);
  topic.addEventListener('change', filter);
  language.addEventListener('change', filter);
  tag.addEventListener('change', filter);
  window.addEventListener('popstate', restore);
  reset.addEventListener('click', () => {
    search.value = ''; topic.value = ''; tag.value = ''; language.value = ''; more.open = false; filter(); search.focus();
  });
  restore();
})();
