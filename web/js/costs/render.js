import { renderCostsForm } from '../views/costs-form.js';
import { renderCostsHero } from '../views/costs-hero.js';
import { renderCostsList } from '../views/costs-list.js';
import { renderCostsMail } from '../views/costs-mail.js';
import { renderCostsMonths } from '../views/costs-months.js';

let last = '';

/** Live requests notify many times a second; redraw costs only when they change, so a half-filled form survives. */
export function renderCosts(s) {
  const key = `${s.costsRev}|${s.scope}|${s.editing ? s.editing.id : ''}`;
  if (key === last) return;
  last = key;
  renderCostsHero(s);
  renderCostsMonths(s);
  renderCostsList(s);
  renderCostsForm(s);
  renderCostsMail(s);
}
