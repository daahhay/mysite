(() => {
  const article = document.querySelector('.article-body');
  const contents = document.querySelector('.article-toc');
  const russian = document.documentElement.lang === 'ru';
  const compact = matchMedia('(max-width: 860px)');
  const top = document.querySelector('.article-head h1');
  const controls = document.createElement('div');
  controls.className = 'reader-controls';
  document.body.append(controls);

  function button(parent, label, name) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = name;
    control.textContent = label;
    parent.append(control);
    return control;
  }

  function dialog(name, label) {
    const view = document.createElement('dialog');
    view.className = name;
    view.setAttribute('aria-label', label);
    const close = button(view, russian ? 'Закрыть' : 'Close', 'reader-close');
    close.autofocus = true;
    close.addEventListener('click', () => view.close());
    view.addEventListener('click', event => {
      if (event.target === view) view.close();
    });
    document.body.append(view);
    return view;
  }

  const links = Array.from(contents?.querySelectorAll('ol a') || [], link => ({
    link, section: document.getElementById(link.hash.slice(1))
  })).filter(item => item.section);
  const list = contents?.querySelector('ol');
  let active;
  function revealActive() {
    if (!active || !list.clientHeight) return;
    const rect = active.link.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      list.scrollTop += rect.top - bounds.top - bounds.height / 3;
    }
  }

  if (contents && typeof HTMLDialogElement !== 'undefined') {
    const label = contents.querySelector('h2').textContent;
    const open = button(controls, label, 'reader-contents');
    const popup = dialog('reader-menu', label);
    open.setAttribute('aria-haspopup', 'dialog');
    const position = document.createComment('Article contents');
    let destination;
    contents.before(position);
    document.body.classList.add('reader-enhanced');
    open.addEventListener('click', () => {
      popup.append(contents);
      popup.showModal();
      revealActive();
    });
    popup.addEventListener('close', () => {
      position.after(contents);
      if (destination) {
        const section = destination;
        destination = null;
        const hash = '#' + section.id;
        // The modal has restored focus and released the page's scroll lock.
        if (location.hash !== hash) location.hash = hash;
        section.tabIndex = -1;
        section.focus({preventScroll: true});
        section.scrollIntoView({block: 'start'});
      } else {
        revealActive();
      }
    });
    compact.addEventListener('change', () => {
      if (!compact.matches && popup.open) popup.close();
    });
    list.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (!link || !popup.open || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const section = document.getElementById(link.hash.slice(1));
      if (!section) return;
      event.preventDefault();
      destination = section;
      popup.close();
    });
  }

  const goUp = button(controls, russian ? 'Наверх' : 'Back to top', 'reader-top');
  goUp.addEventListener('click', () => {
    top.tabIndex = -1;
    top.focus({preventScroll: true});
    window.scrollTo({top: 0});
  });

  const progress = document.createElement('div');
  progress.className = 'reader-progress';
  progress.setAttribute('aria-hidden', 'true');
  document.body.append(progress);
  let frame;
  function update() {
    frame = null;
    const bounds = article.getBoundingClientRect();
    const offset = window.innerHeight / 4;
    const length = Math.max(1, bounds.height + offset - window.innerHeight);
    const fraction = Math.max(0, Math.min(1, (offset - bounds.top) / length));
    progress.style.transform = 'scaleX(' + fraction + ')';
    goUp.hidden = window.scrollY < window.innerHeight * 0.6;
    let current;
    // The section positions follow document order, even after images change height.
    let low = 0;
    let high = links.length;
    while (low < high) {
      const mid = Math.floor((high + low) / 2);
      if (links[mid].section.getBoundingClientRect().top <= offset) {
        current = links[mid];
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    if (fraction === 1 && links.length) current = links[links.length - 1];
    if (current !== active) {
      active?.link.removeAttribute('aria-current');
      active = current;
      active?.link.setAttribute('aria-current', 'location');
      revealActive();
    }
  }

  function queueUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener('scroll', queueUpdate, {passive: true});
  window.addEventListener('resize', queueUpdate);
  window.addEventListener('pageshow', queueUpdate);
  if ('ResizeObserver' in window) new ResizeObserver(queueUpdate).observe(article);
  update();

  for (const table of article.querySelectorAll('.table-wrap')) {
    table.tabIndex = 0;
    table.setAttribute('role', 'region');
    table.setAttribute('aria-label', russian ? 'Таблица с прокруткой' : 'Scrollable table');
  }

  if (typeof HTMLDialogElement === 'undefined') return;
  const expand = russian ? 'Увеличить изображение' : 'Enlarge figure';
  const viewer = dialog('reader-figure', expand);
  const picture = document.createElement('img');
  const canvas = document.createElement('div');
  canvas.className = 'reader-canvas';
  canvas.append(picture);
  viewer.append(canvas);
  const magnify = button(viewer, '', 'reader-magnify');
  function setZoom(zoomed) {
    canvas.classList.toggle('zoomed', zoomed);
    magnify.textContent = zoomed
      ? (russian ? 'Уместить' : 'Fit to screen')
      : (russian ? 'Увеличить' : 'Zoom in');
  }
  function toggleZoom() {
    setZoom(!canvas.classList.contains('zoomed'));
  }
  magnify.addEventListener('click', toggleZoom);
  picture.addEventListener('click', toggleZoom);
  viewer.addEventListener('close', () => picture.removeAttribute('src'));

  for (const image of document.querySelectorAll('.article-body img, .article-cover img')) {
    if (image.closest('a, button')) continue;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'reader-expand';
    trigger.setAttribute('aria-label', image.alt ? expand + ' - ' + image.alt : expand);
    trigger.setAttribute('aria-haspopup', 'dialog');
    image.before(trigger);
    trigger.append(image);
    trigger.addEventListener('click', () => {
      picture.alt = image.alt;
      picture.src = image.currentSrc || image.src;
      setZoom(false);
      viewer.showModal();
      canvas.scrollTo(0, 0);
    });
  }
})();
