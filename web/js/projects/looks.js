import { colorFromName, readable } from './color.js';

/** Names shown when a project has none of its own. */
const NAMES = { '~': 'Home folder', '': 'Scratch and temporary folders' };

/** A project's name, color and icon: what was set for it, else the defaults. */
export function lookOf(project, looks) {
  const set = looks.find((l) => l.project === project) || {};
  return {
    project,
    name: set.name || NAMES[project] || project,
    color: readable(set.color || colorFromName(project)),
    rawColor: set.color || '',
    icon: set.icon || '',
    setName: set.name || '',
    repo: set.repo || '',
  };
}
