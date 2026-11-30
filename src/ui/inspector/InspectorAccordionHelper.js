/**
 * Smooth CSS Grid accordion state updater for PropertyInspector.
 */

export function applyAccordionCollapsedState({
  accordion,
  header,
  collapseWrapper,
  arrowSpan,
  isCollapsed
}) {
  const collapsed = Boolean(isCollapsed);

  if (accordion && accordion.classList) {
    if (typeof accordion.classList.toggle === 'function') {
      accordion.classList.toggle(
        'is-collapsed',
        collapsed
      );
    } else if (
      collapsed &&
      typeof accordion.classList.add === 'function'
    ) {
      accordion.classList.add('is-collapsed');
    } else if (
      !collapsed &&
      typeof accordion.classList.remove === 'function'
    ) {
      accordion.classList.remove('is-collapsed');
    }
  }

  if (header && header.classList) {
    if (typeof header.classList.toggle === 'function') {
      header.classList.toggle(
        'active',
        !collapsed
      );
    } else if (
      !collapsed &&
      typeof header.classList.add === 'function'
    ) {
      header.classList.add('active');
    } else if (
      collapsed &&
      typeof header.classList.remove === 'function'
    ) {
      header.classList.remove('active');
    }
    if (typeof header.setAttribute === 'function') {
      header.setAttribute(
        'aria-expanded',
        String(!collapsed)
      );
    }
  }

  if (
    collapseWrapper &&
    typeof collapseWrapper.setAttribute === 'function'
  ) {
    collapseWrapper.setAttribute(
      'aria-hidden',
      String(collapsed)
    );
  }

  if (arrowSpan && arrowSpan.classList) {
    if (typeof arrowSpan.classList.toggle === 'function') {
      arrowSpan.classList.toggle(
        'is-collapsed',
        collapsed
      );
    } else if (
      collapsed &&
      typeof arrowSpan.classList.add === 'function'
    ) {
      arrowSpan.classList.add('is-collapsed');
    } else if (
      !collapsed &&
      typeof arrowSpan.classList.remove === 'function'
    ) {
      arrowSpan.classList.remove('is-collapsed');
    }
  }
}
