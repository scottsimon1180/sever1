/* UIAlertView. Resolves with the index of the button that was tapped. */

import { escapeHtml } from './icon-view.js';

let open = null;

export function showAlert(layer, { title, message, buttons }) {
  /* One at a time, as UIKit queued them: an alert asked for while another
     is up waits its turn. It is never handed the other's answer -- "OK" to
     an alarm is not "Delete" to an app. */
  if (open) return open.then(() => showAlert(layer, { title, message, buttons }));

  layer.hidden = false;
  layer.classList.remove('is-closing');
  layer.innerHTML =
    '<div class="alert" role="alertdialog" aria-modal="true">' +
      `<h2 class="alert__title">${escapeHtml(title)}</h2>` +
      (message ? `<p class="alert__text">${escapeHtml(message)}</p>` : '') +
      '<div class="alert__buttons">' +
        /* Of two buttons, UIKit draws the first -- the cancel button --
           darker. */
        buttons
          .map((label, i) => {
            const cancel = buttons.length === 2 && i === 0 ? ' alert__button--cancel' : '';
            return `<button class="alert__button${cancel}" type="button" data-index="${i}">${escapeHtml(label)}</button>`;
          })
          .join('') +
      '</div>' +
    '</div>';

  /* The layer outlives each alert, so each alert's listeners go with it. */
  const wiring = new AbortController();
  const signal = wiring.signal;

  open = new Promise((resolve) => {
    const finish = (index) => {
      wiring.abort();
      layer.classList.add('is-closing');
      window.setTimeout(() => {
        layer.hidden = true;
        layer.innerHTML = '';
        layer.classList.remove('is-closing');
        open = null;
        resolve(index);
      }, 200); /* the fade-out in css/alert.css */
    };

    /* A button answers the touch that began on it. A finger already down
       when the alert came up -- an alarm going off under a thumb -- is not
       pressing whatever button it happens to lift over; and a second finger
       resting on the glass takes nothing from the first. */
    let press = null;   // { id, button }
    const unlight = () => {
      layer.querySelectorAll('.alert__button').forEach((b) => b.classList.remove('is-pressed'));
    };

    layer.addEventListener('pointerdown', (event) => {
      const button = event.target.closest('.alert__button');
      if (!button) return;
      unlight();
      press = { id: event.pointerId, button };
      button.classList.add('is-pressed');
    }, { signal });

    /* On the window: a mouse let go outside the screen still lets go. */
    window.addEventListener('pointerup', (event) => {
      if (!press || event.pointerId !== press.id) return;
      const { button } = press;
      press = null;
      unlight();
      const target = event.target instanceof Element ? event.target : null;
      if (target && target.closest('.alert__button') === button) finish(Number(button.dataset.index));
    }, { signal });

    window.addEventListener('pointercancel', (event) => {
      if (!press || event.pointerId !== press.id) return;
      press = null;
      unlight();
    }, { signal });
  });

  return open;
}

export const alertIsOpen = () => Boolean(open);
