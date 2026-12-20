import { For, onSettled } from 'solid-js';

export interface TimelineProps {
  cuts: { label: string; url: string }[];
  current: string;
}

export default function Timeline(props: TimelineProps) {
  let nav: HTMLElement | undefined;
  onSettled(() => {
    if (!nav) return;
    nav.dataset.ready = 'true';
    if (
      location.hash === '#timeline' &&
      (document.activeElement === nav || document.activeElement === document.body)
    ) {
      nav.querySelector<HTMLAnchorElement>('[aria-current]')?.focus({ preventScroll: true });
    }
  });
  function move(event: KeyboardEvent) {
    if (!nav || event.altKey || event.metaKey || event.ctrlKey) return;
    const links = Array.from(nav.querySelectorAll('a'));
    const current = links.findIndex((link) => link === document.activeElement);
    if (current < 0) return;
    let index = current;
    switch (event.key) {
      case 'ArrowRight':
        index++;
        break;
      case 'ArrowLeft':
        index--;
        break;
      case 'Home':
        index = 0;
        break;
      case 'End':
        index = links.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    links[index]?.focus();
  }
  return (
    <nav
      id="timeline"
      tabindex="-1"
      aria-label="Edition timeline"
      ref={(element) => {
        nav = element;
      }}
      onKeyDown={move}
    >
      <For each={props.cuts}>
        {(cut) => (
          <a
            href={cut.url + '#timeline'}
            aria-current={cut.url === props.current ? 'page' : undefined}
          >
            {cut.label}
          </a>
        )}
      </For>
    </nav>
  );
}
