import { CLOUD } from './icons.js';
import { h } from './dialog.js';

export const STATE_TEXT = {
  waiting: 'Google Drive: changes go up in a moment',
  syncing: 'Google Drive: sending…',
  synced: 'In Google Drive',
  offline: 'Google Drive can’t be reached: STET keeps trying, and everything is saved on this computer',
  conflict: 'Changed in Google Drive on another computer',
  error: 'Google Drive: not sent',
};

export const cloudMarkup = (state) => CLOUD + (['offline', 'error', 'conflict'].includes(state) ? '<span class="d-bang" aria-hidden="true">!</span>' : '');

export function recentCloud(state) {
  const title = STATE_TEXT[state] || 'Not synced with Google Drive';
  return h('span', { class: 'rc-cloud d-' + state, role: 'img', 'aria-label': title, title, html: cloudMarkup(state) });
}
