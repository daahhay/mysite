const portrait = document.querySelector('.portrait img');
if (portrait) {
  const reveal = () => portrait.classList.add('loaded');
  if (portrait.complete) reveal();
  else portrait.addEventListener('load', reveal, {once: true});
}
