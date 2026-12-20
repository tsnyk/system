import * as migration_20261211_094410_initial from './20261211_094410_initial';
import * as migration_20261219_180514_branding from './20261219_180514_branding';
import * as migration_20261220_060605_git_remotes from './20261220_060605_git_remotes';

export const migrations = [
  {
    up: migration_20261211_094410_initial.up,
    down: migration_20261211_094410_initial.down,
    name: '20261211_094410_initial',
  },
  {
    up: migration_20261219_180514_branding.up,
    down: migration_20261219_180514_branding.down,
    name: '20261219_180514_branding',
  },
  {
    up: migration_20261220_060605_git_remotes.up,
    down: migration_20261220_060605_git_remotes.down,
    name: '20261220_060605_git_remotes'
  },
];
