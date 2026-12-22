const search = document.querySelector('#drug-search');
if (search) {
  const normalize = value => value.normalize('NFKD').toLocaleLowerCase().replace(/\p{M}/gu,'');
  const rows = [...document.querySelectorAll('.drug-row')];
  const folders = [...document.querySelectorAll('[data-folder]')];
  const letters = [...document.querySelectorAll('[data-letter-filter]')];
  const language = document.querySelector('#drug-language');
  const status = document.querySelector('.drug-list-status');
  const clear = document.querySelector('#drug-clear');
  const smallLibrary = document.querySelector('.drug-filters').hidden;
  const params = new URLSearchParams(location.search);
  let category = params.get('category') || '', letter = params.get('letter') || '';
  search.value = params.get('q') || '';
  language.value = params.get('language') || '';
  function filter(updateUrl = true) {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    let count = 0;
    const shown = new Set();
    for (const row of rows) {
      const categories = JSON.parse(row.dataset.categories);
      row.hidden = !(!shown.has(row.dataset.group) && (!language.value || row.dataset.language===language.value) && terms.every(t=>normalize(row.dataset.search).includes(t)) &&
        (!category || categories.some(c=>c===category || c.startsWith(category+' / '))) &&
        (!letter || row.dataset.letter===letter));
      if (!row.hidden) {count++; shown.add(row.dataset.group);}
    }
    const filtered = Boolean(terms.length || category || letter || language.value);
    status.hidden = smallLibrary && !filtered;
    clear.hidden = !filtered;
    document.querySelector('#drug-count').textContent = count + (count===1?' drug':' drugs');
    document.querySelector('#drug-empty').hidden = count>0;
    folders.forEach(a=>{if(a.dataset.folder===category)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');});
    letters.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.letterFilter===letter)));
    if(updateUrl){
      const query = new URLSearchParams();
      if(language.value)query.set('language',language.value);
      if(category)query.set('category',category);
      if(letter)query.set('letter',letter);
      if(search.value)query.set('q',search.value);
      history.replaceState(null,'',location.pathname+(query.size?'?'+query:''));
    }
  }
  folders.forEach(a=>a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();category=a.dataset.folder;filter();}));
  letters.forEach(b=>b.addEventListener('click',()=>{letter=b.dataset.letterFilter;filter();}));
  language.addEventListener('change',()=>filter());
  search.addEventListener('input',()=>filter());
  clear.addEventListener('click', () => {
    category = letter = search.value = language.value = '';
    filter();
    search.focus();
  });
  addEventListener('popstate',()=>{const p=new URLSearchParams(location.search);category=p.get('category')||'';letter=p.get('letter')||'';search.value=p.get('q')||'';language.value=p.get('language')||'';filter(false);});
  filter(false);
}

const chapters = document.querySelector('.drug-chapters');
if (chapters) {
  const links = [...chapters.querySelectorAll('a')];
  const headings = links.map(link => document.getElementById(link.hash.slice(1)));
  const mobile = matchMedia('(max-width: 820px)');
  const setLayout = () => { chapters.open = !mobile.matches; };
  setLayout();
  mobile.addEventListener('change', setLayout);
  chapters.addEventListener('click', event => {
    if (mobile.matches && event.target.closest('a')) chapters.open = false;
  });

  // Use document anchors so the whole reference is searchable, printable and shareable.
  let current;
  function showCurrentSection() {
    const top = mobile.matches ? 100 : 60;
    let index = 0;
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].getBoundingClientRect().top > top) break;
      index = i;
    }
    const next = links[index];
    if (next === current) return;
    current?.removeAttribute('aria-current');
    next.setAttribute('aria-current', 'location');
    current = next;
    if (chapters.open && !mobile.matches) {
      const area = chapters.getBoundingClientRect();
      const bounds = next.getBoundingClientRect();
      if (bounds.top < area.top || bounds.bottom > area.bottom) {
        chapters.scrollTop += bounds.top - area.top - area.height / 2;
      }
    }
  }
  showCurrentSection();
  addEventListener('scroll', showCurrentSection, {passive: true});
  addEventListener('resize', showCurrentSection);
}
