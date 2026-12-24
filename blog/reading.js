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

  const canonical = new URL(document.querySelector('link[rel="canonical"]')?.href || location.href);
  canonical.search = canonical.hash = '';
  const status = document.createElement('div');
  status.className = 'reader-copy-status';
  status.setAttribute('role', 'status');
  document.body.append(status);
  const manual = document.createElement('input');
  manual.className = 'reader-copy-manual';
  manual.type = 'url';
  manual.readOnly = true;
  manual.setAttribute('aria-label', russian ? 'Постоянная ссылка' : 'Permanent link');
  let statusTimer;
  let copyAttempt = 0;

  function copyMessage(message, duration) {
    clearTimeout(statusTimer);
    status.textContent = message;
    statusTimer = setTimeout(() => { status.textContent = ''; }, duration);
  }

  const sectionHeadings = [...article.querySelectorAll('h1, h2, h3, h4')];
  for (const [index, heading] of [top, ...sectionHeadings].entries()) {
    const isTitle = heading === top;
    const fragment = heading.id || heading.parentElement.closest('section[id]')?.id;
    const label = heading.textContent.trim();
    if ((!isTitle && !fragment) || !label) continue;
    const url = new URL(canonical);
    if (!isTitle) url.hash = fragment;

    // Keep the icon's control label separate from the heading's accessible name.
    const headingText = document.createElement('span');
    headingText.id = 'reader-heading-text-' + index;
    headingText.append(...heading.childNodes);
    heading.append(headingText);
    heading.setAttribute('aria-labelledby', headingText.id);
    const copy = button(heading, '', 'reader-copy-link');
    copy.title = russian ? 'Скопировать ссылку' : 'Copy link';
    copy.setAttribute('aria-label', isTitle
      ? (russian ? 'Скопировать ссылку на статью' : 'Copy article link')
      : (russian ? 'Скопировать ссылку на раздел: ' : 'Copy link to section: ') + label);
    copy.innerHTML = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" '
      + 'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M10 13.5a4 4 0 0 0 5.7 0l3.8-3.8a4 4 0 1 0-5.7-5.7l-2 2"/>'
      + '<path d="M14 10.5a4 4 0 0 0-5.7 0l-3.8 3.8a4 4 0 0 0 5.7 5.7l2-2"/></svg>';
    copy.addEventListener('click', async () => {
      const attempt = ++copyAttempt;
      manual.remove();
      try {
        await navigator.clipboard.writeText(url.href);
        if (attempt === copyAttempt) copyMessage(russian ? 'Ссылка скопирована' : 'Link copied', 2400);
      } catch {
        if (attempt !== copyAttempt) return;
        manual.value = url.href;
        heading.after(manual);
        manual.focus({preventScroll: true});
        manual.select();
        copyMessage(russian ? 'Скопируйте выделенную ссылку' : 'Copy the selected link', 5000);
      }
    });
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
