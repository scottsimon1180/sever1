/* The inspector's Related list. Desktop only: the phone sheet has no room for
 * it and nothing inside it may change its height.
 *
 * One list: the fill twin, a short variant preview, then a relevance-ranked
 * mix of families, each outline beside its fill twin. js/search/
 * related.js decides the order and where the list ends.
 *
 * Picking a symbol here delegates to main.js, which makes it the app-wide
 * selection and synchronizes the category, grid and inspector panes. */

import { $, escapeHtml } from "../lib/dom.js";
import { getName, renderSvg } from "../data/sheet-loader.js";
import { relatedTo } from "../search/related.js";
import { isDesktop } from "./layout.js";
import { autohideScrollbar } from "./overlay-scrollbar.js";

function tiles(indices) {
  return indices.map((index) => {
    const name = escapeHtml(getName(index));
    return (
      '<button class="related__tile" type="button" data-icon="' + index +
      '" aria-label="' + name + '" title="' + name + '">' +
      renderSvg(index) + "</button>"
    );
  }).join("");
}

/* What the list is currently showing. `relatedTo` is a pure function of the
   icon, so the same icon at the same width always yields the same tiles: a
   caller that asks for them again -- syncLayout runs on every resize event --
   would rebuild hundreds of inline SVGs, throw away the reader's scroll
   position, and drop focus, all to redraw what is already there. */
let drawnFor = -1;
let drawnDesktop = null;

/** Show the list for `index`, or hide it for -1 and on the phone. */
export function renderRelated(index) {
  const desktop = isDesktop();
  if (index === drawnFor && desktop === drawnDesktop) return;
  drawnFor = index;
  drawnDesktop = desktop;

  const section = $("modal-related");
  if (index === -1 || !desktop) {
    section.hidden = true;
    return;
  }

  // Checked before the tiles are replaced, while the one pressed still has it.
  const hadFocus = section.contains(document.activeElement);
  const shown = relatedTo(index);

  $("related-list").innerHTML = tiles(shown);
  $("related-count").textContent = shown.length.toLocaleString();
  section.hidden = shown.length === 0;
  $("related-scroll").scrollTop = 0;

  /* A tile picked from the keyboard is replaced along with the rest, which
     would drop focus back to the top of the document. Keep it in the list. */
  if (hadFocus && !section.hidden) {
    section.querySelector(".related__tile").focus({ preventScroll: true });
  }
}

export function initRelated({ onPick }) {
  const section = $("modal-related");
  autohideScrollbar($("related-scroll"));
  section.addEventListener("click", (event) => {
    const tile = event.target.closest(".related__tile");
    if (tile) onPick(Number(tile.dataset.icon));
  });
}
