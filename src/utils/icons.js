import { svgEl } from './dom.js';

function baseSvg(children) {
  return svgEl('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, children);
}

export const icons = {
  edit: () => baseSvg([
    svgEl('path', { d: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7' }),
    svgEl('path', { d: 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z' })
  ]),
  dup: () => baseSvg([
    svgEl('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
    svgEl('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })
  ]),
  del: () => baseSvg([
    svgEl('polyline', { points: '3 6 5 6 21 6' }),
    svgEl('path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }),
    svgEl('path', { d: 'M10 11v6' }),
    svgEl('path', { d: 'M14 11v6' })
  ]),
  delFolder: () => baseSvg([
    svgEl('polyline', { points: '3 6 5 6 21 6' }),
    svgEl('path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' })
  ]),
  folderBadge: () => svgEl('svg', { width: 10, height: 10, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }, [
    svgEl('path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' })
  ]),
  folderIcon: () => svgEl('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, [
    svgEl('path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' })
  ]),
  dragHandle: () => svgEl('svg', { width: 14, height: 14, viewBox: '0 0 20 20', fill: 'currentColor', style: 'pointer-events:none;display:block' }, [
    svgEl('circle', { cx: 7, cy: 4, r: 1.6 }), svgEl('circle', { cx: 13, cy: 4, r: 1.6 }),
    svgEl('circle', { cx: 7, cy: 10, r: 1.6 }), svgEl('circle', { cx: 13, cy: 10, r: 1.6 }),
    svgEl('circle', { cx: 7, cy: 16, r: 1.6 }), svgEl('circle', { cx: 13, cy: 16, r: 1.6 })
  ]),
  openAll: () => svgEl('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.3, 'stroke-linecap': 'round' }, [
    svgEl('path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }),
    svgEl('polyline', { points: '15 3 21 3 21 9' }),
    svgEl('line', { x1: 10, y1: 14, x2: 21, y2: 3 })
  ]),
  chevronDown: () => svgEl('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, [
    svgEl('polyline', { points: '6 9 12 15 18 9' })
  ]),
  chevronRight: () => svgEl('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, [
    svgEl('polyline', { points: '9 18 15 12 9 6' })
  ]),
  refresh: () => baseSvg([
    svgEl('polyline', { points: '23 4 23 10 17 10' }),
    svgEl('polyline', { points: '1 20 1 14 7 14' }),
    svgEl('path', { d: 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' })
  ]),
  pin: () => baseSvg([
    svgEl('path', { d: 'M12 2v20M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' })
  ]),
  emptyIcon: () => svgEl('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, [
    svgEl('rect', { x: 3, y: 3, width: 18, height: 18, rx: 3 }),
    svgEl('circle', { cx: 8.5, cy: 8.5, r: 1.5 }),
    svgEl('polyline', { points: '21 15 16 10 5 21' })
  ]),
  copied: () => svgEl('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.8, 'stroke-linecap': 'round' }, [
    svgEl('polyline', { points: '20 6 9 17 4 12' })
  ]),
  copyUrl: () => svgEl('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.3, 'stroke-linecap': 'round' }, [
    svgEl('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
    svgEl('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })
  ]),
  folderLarge: () => svgEl('svg', { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, [
    svgEl('path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' })
  ]),
  backArrow: () => baseSvg([
    svgEl('path', { d: 'M19 12H5M12 19l-7-7 7-7' })
  ]),
  add: () => baseSvg([
    svgEl('path', { d: 'M12 5v14' }),
    svgEl('path', { d: 'M5 12h14' })
  ]),
  settings: () => baseSvg([
    svgEl('circle', { cx: 12, cy: 12, r: 3 }),
    svgEl('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z' })
  ])
};
