# Results (2026-12-20T17:25:49.977Z, Chromium 159.0.8154.6)

## CPU 1x

| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | mount ×300: plain | 3.0 | 3.1 | 0.97× | 3.5 | 3.6 | 0.99× |
| micro | unmount ×300: plain | 0.6 | 0.5 | 1.20× | 1.1 | 1.0 | 1.07× |
| micro | mount ×300: button | 4.7 | 5.1 | 0.93× | 5.2 | 5.7 | 0.91× |
| micro | unmount ×300: button | 0.7 | 0.7 | 1.00× | 1.2 | 1.3 | 0.92× |
| micro | mount ×300: checkbox | 14.9 | 13.8 | 1.08× | 14.8 | 13.8 | 1.07× |
| micro | unmount ×300: checkbox | 1.5 | 1.3 | 1.12× | 2.0 | 1.9 | 1.04× |
| micro | mount ×300: switch | 12.4 | 10.1 | 1.23× | 12.2 | 10.7 | 1.15× |
| micro | unmount ×300: switch | 1.2 | 0.9 | 1.33× | 1.7 | 1.6 | 1.08× |
| micro | mount ×300: progress | 8.3 | 9.2 | 0.90× | 8.7 | 9.6 | 0.90× |
| micro | unmount ×300: progress | 1.2 | 0.8 | 1.44× | 1.6 | 1.4 | 1.12× |
| micro | mount ×300: numberfield | 30.4 | 28.6 | 1.06× | 29.7 | 28.0 | 1.06× |
| micro | unmount ×300: numberfield | 2.9 | 2.7 | 1.07× | 3.4 | 3.4 | 1.00× |
| micro | mount ×300: tooltip | 11.4 | 16.5 | 0.69× | 11.5 | 15.9 | 0.72× |
| micro | unmount ×300: tooltip | 2.2 | 3.2 | 0.70× | 2.7 | 3.9 | 0.69× |
| micro | mount ×300: popover | 12.1 | 16.6 | 0.73× | 12.4 | 16.4 | 0.76× |
| micro | unmount ×300: popover | 2.4 | 2.9 | 0.81× | 2.8 | 3.6 | 0.78× |
| micro | mount ×300: menu | 19.3 | 30.5 | 0.63× | 19.1 | 28.9 | 0.66× |
| micro | unmount ×300: menu | 3.6 | 5.1 | 0.71× | 4.0 | 6.0 | 0.67× |
| micro | mount ×300: select | 44.1 | 41.8 | 1.06× | 53.7 | 40.2 | 1.34× |
| micro | unmount ×300: select | 5.4 | 7.7 | 0.70× | 5.8 | 8.4 | 0.69× |
| table | mount (cold, 1st) | 185 | 207 | 0.89× | 183 | 197 | 0.93× |
| table | mount | 154 | 152 | 1.01× | 149 | 169 | 0.88× |
| table | select all | 75.1 | 17.5 | 4.30× | 78.8 | 25.6 | 3.08× |
| table | deselect all | 75.9 | 23.1 | 3.28× | 80.2 | 27.4 | 2.93× |
| table | toggle row checkbox | 15.9 | 14.5 | 1.10× | 17.7 | 20.3 | 0.87× |
| table | update every 10th row | 19.3 | 20.2 | 0.96× | 14.2 | 11.9 | 1.20× |
| table | open select | 31.6 | 28.3 | 1.12× | 30.1 | 33.6 | 0.90× |
| table | close select | 39.7 | 40.8 | 0.98× | 21.0 | 21.0 | 1.00× |
| table | open menu | 31.3 | 30.1 | 1.04× | 28.4 | 30.6 | 0.93× |
| table | close menu | 40.0 | 41.2 | 0.97× | 21.5 | 21.0 | 1.03× |
| table | show tooltip (hover) | 6.8 | 7.5 | 0.92× | 13.6 | 15.7 | 0.86× |
| table | hide tooltip | 6.0 | 8.4 | 0.72× | 10.5 | 15.2 | 0.69× |
| table | number field increment | 29.8 | 32.0 | 0.93× | 31.8 | 32.4 | 0.98× |
| table | unmount | 31.0 | 42.5 | 0.73× | 31.5 | 42.5 | 0.74× |
| combobox | mount (cold, 1st) | 15.0 | 14.8 | 1.01× | 15.6 | 15.8 | 0.99× |
| combobox | mount | 16.5 | 16.9 | 0.98× | 3.2 | 3.1 | 1.01× |
| combobox | open (1000 items) | 35.1 | 43.2 | 0.81× | 24.7 | 31.2 | 0.79× |
| combobox | type to filter | 17.2 | 15.2 | 1.13× | 8.4 | 6.1 | 1.38× |
| combobox | clear filter (restore 1000) | 24.7 | 25.7 | 0.96× | 25.0 | 25.1 | 1.00× |
| combobox | arrow down | 16.3 | 16.0 | 1.02× | 3.1 | 2.9 | 1.04× |
| combobox | select with Enter (close) | 32.7 | 31.7 | 1.03× | 18.3 | 12.3 | 1.50× |
| combobox | close with Escape | 32.5 | 32.4 | 1.00× | 11.8 | 10.1 | 1.18× |
| combobox | unmount | 15.8 | 16.4 | 0.96× | 1.3 | 1.6 | 0.84× |
| form | mount (cold, 1st) | 41.5 | 44.9 | 0.92× | 39.9 | 44.1 | 0.90× |
| form | mount | 29.0 | 29.9 | 0.97× | 29.9 | 39.0 | 0.77× |
| form | keystroke in field | 15.8 | 15.9 | 0.99× | 9.8 | 6.4 | 1.52× |
| form | slider ArrowRight | 15.2 | 15.6 | 0.97× | 8.5 | 7.7 | 1.10× |
| form | radio change | 13.8 | 14.2 | 0.97× | 18.0 | 15.8 | 1.14× |
| form | switch tab (remount panel) | 27.2 | 26.4 | 1.03× | 30.5 | 28.9 | 1.06× |
| form | submit (validate, show errors) | 15.8 | 15.8 | 1.00× | 21.9 | 10.6 | 2.06× |
| form | unmount | 16.3 | 15.6 | 1.05× | 4.6 | 7.3 | 0.64× |
| overlays | mount (cold, 1st) | 22.1 | 15.3 | 1.44× | 15.8 | 15.7 | 1.00× |
| overlays | mount | 16.5 | 16.1 | 1.02× | 7.8 | 6.7 | 1.16× |
| overlays | open dialog (40 switches) | 15.6 | 15.6 | 1.00× | 20.1 | 16.2 | 1.24× |
| overlays | close dialog | 32.3 | 32.9 | 0.98× | 6.0 | 5.6 | 1.07× |
| overlays | open menu | 30.4 | 31.7 | 0.96× | 20.3 | 15.4 | 1.32× |
| overlays | open submenu (ArrowRight) | 16.9 | 17.4 | 0.97× | 13.3 | 9.3 | 1.42× |
| overlays | close menu tree | 29.9 | 31.9 | 0.93× | 14.8 | 8.3 | 1.79× |
| overlays | open popover | 15.0 | 14.9 | 1.01× | 14.6 | 10.4 | 1.41× |
| overlays | close popover | 13.1 | 30.6 | 0.43× | 6.9 | 5.8 | 1.18× |
| overlays | accordion expand | 13.9 | 14.3 | 0.97× | 10.9 | 7.5 | 1.45× |
| overlays | accordion collapse | 13.6 | 14.4 | 0.95× | 10.3 | 6.0 | 1.72× |
| overlays | unmount | 14.4 | 16.2 | 0.89× | 3.4 | 2.7 | 1.27× |

## CPU 4x

| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | mount ×300: plain | 12.4 | 12.4 | 1.00× | 12.9 | 13.0 | 1.00× |
| micro | unmount ×300: plain | 2.3 | 2.0 | 1.18× | 2.8 | 2.7 | 1.05× |
| micro | mount ×300: button | 17.4 | 20.3 | 0.85× | 18.1 | 20.9 | 0.87× |
| micro | unmount ×300: button | 2.6 | 2.8 | 0.93× | 3.0 | 3.5 | 0.85× |
| micro | mount ×300: checkbox | 56.1 | 51.5 | 1.09× | 56.5 | 52.4 | 1.08× |
| micro | unmount ×300: checkbox | 4.7 | 4.6 | 1.03× | 6.0 | 5.5 | 1.10× |
| micro | mount ×300: switch | 45.4 | 38.7 | 1.17× | 45.8 | 41.9 | 1.09× |
| micro | unmount ×300: switch | 4.3 | 3.5 | 1.23× | 5.0 | 4.4 | 1.15× |
| micro | mount ×300: progress | 31.0 | 35.8 | 0.86× | 32.2 | 37.0 | 0.87× |
| micro | unmount ×300: progress | 4.1 | 3.6 | 1.14× | 4.8 | 4.4 | 1.10× |
| micro | mount ×300: numberfield | 109 | 106 | 1.03× | 109 | 106 | 1.02× |
| micro | unmount ×300: numberfield | 10.9 | 9.8 | 1.12× | 11.9 | 10.8 | 1.10× |
| micro | mount ×300: tooltip | 40.9 | 57.9 | 0.71× | 42.0 | 59.4 | 0.71× |
| micro | unmount ×300: tooltip | 8.1 | 12.6 | 0.64× | 8.7 | 13.9 | 0.63× |
| micro | mount ×300: popover | 44.0 | 58.1 | 0.76× | 45.5 | 60.2 | 0.75× |
| micro | unmount ×300: popover | 8.2 | 10.8 | 0.76× | 9.0 | 11.9 | 0.75× |
| micro | mount ×300: menu | 71.7 | 107 | 0.67× | 72.3 | 107 | 0.67× |
| micro | unmount ×300: menu | 14.0 | 19.5 | 0.72× | 15.3 | 21.2 | 0.72× |
| micro | mount ×300: select | 158 | 151 | 1.04× | 174 | 151 | 1.15× |
| micro | unmount ×300: select | 20.1 | 29.0 | 0.70× | 20.7 | 30.2 | 0.69× |
| table | mount (cold, 1st) | 715 | 786 | 0.91× | 721 | 787 | 0.92× |
| table | mount | 532 | 593 | 0.90× | 538 | 605 | 0.89× |
| table | select all | 296 | 67.8 | 4.36× | 314 | 99.9 | 3.14× |
| table | deselect all | 298 | 71.3 | 4.19× | 314 | 87.9 | 3.57× |
| table | toggle row checkbox | 25.3 | 21.3 | 1.19× | 44.1 | 38.2 | 1.15× |
| table | update every 10th row | 42.4 | 26.9 | 1.58× | 43.1 | 20.6 | 2.09× |
| table | open select | 42.0 | 40.3 | 1.04× | 68.3 | 66.6 | 1.03× |
| table | close select | 46.1 | 50.9 | 0.90× | 46.6 | 45.5 | 1.02× |
| table | open menu | 44.7 | 39.8 | 1.12× | 66.6 | 64.6 | 1.03× |
| table | close menu | 46.2 | 28.1 | 1.64× | 48.1 | 44.0 | 1.09× |
| table | show tooltip (hover) | 15.4 | 14.7 | 1.05× | 27.9 | 26.3 | 1.06× |
| table | hide tooltip | 13.3 | 12.5 | 1.06× | 18.5 | 18.0 | 1.03× |
| table | number field increment | 69.7 | 66.4 | 1.05× | 85.5 | 81.7 | 1.05× |
| table | unmount | 105 | 137 | 0.76× | 105 | 138 | 0.76× |
| combobox | mount (cold, 1st) | 58.9 | 53.3 | 1.11× | 60.2 | 55.0 | 1.09× |
| combobox | mount | 8.2 | 18.2 | 0.45× | 5.6 | 6.1 | 0.91× |
| combobox | open (1000 items) | 73.2 | 96.4 | 0.76× | 66.8 | 98.6 | 0.68× |
| combobox | type to filter | 23.6 | 19.8 | 1.19× | 24.1 | 19.0 | 1.27× |
| combobox | clear filter (restore 1000) | 74.6 | 82.3 | 0.91× | 75.2 | 82.6 | 0.91× |
| combobox | arrow down | 16.1 | 15.5 | 1.04× | 5.6 | 4.2 | 1.34× |
| combobox | select with Enter (close) | 53.7 | 30.4 | 1.76× | 56.1 | 28.7 | 1.96× |
| combobox | close with Escape | 19.1 | 32.6 | 0.59× | 19.0 | 19.3 | 0.98× |
| combobox | unmount | 1.5 | 1.6 | 0.94× | 2.1 | 1.8 | 1.16× |
| form | mount (cold, 1st) | 153 | 170 | 0.90× | 155 | 171 | 0.90× |
| form | mount | 40.8 | 47.1 | 0.87× | 41.5 | 53.0 | 0.78× |
| form | keystroke in field | 6.0 | 3.6 | 1.67× | 6.5 | 3.9 | 1.66× |
| form | slider ArrowRight | 5.9 | 3.8 | 1.56× | 6.0 | 4.0 | 1.51× |
| form | radio change | 16.0 | 15.9 | 1.00× | 13.4 | 10.3 | 1.30× |
| form | switch tab (remount panel) | 56.6 | 57.5 | 0.98× | 64.1 | 66.4 | 0.97× |
| form | submit (validate, show errors) | 17.2 | 16.1 | 1.07× | 20.1 | 16.4 | 1.22× |
| form | unmount | 6.7 | 17.7 | 0.38× | 6.6 | 5.6 | 1.17× |
| overlays | mount (cold, 1st) | 56.7 | 60.1 | 0.94× | 57.8 | 61.6 | 0.94× |
| overlays | mount | 8.3 | 19.2 | 0.43× | 8.1 | 9.7 | 0.84× |
| overlays | open dialog (40 switches) | 17.4 | 17.1 | 1.02× | 19.3 | 18.0 | 1.08× |
| overlays | close dialog | 18.1 | 25.7 | 0.70× | 5.9 | 5.3 | 1.12× |
| overlays | open menu | 32.5 | 32.6 | 1.00× | 15.2 | 16.2 | 0.94× |
| overlays | open submenu (ArrowRight) | 10.8 | 18.4 | 0.59× | 10.9 | 10.3 | 1.06× |
| overlays | close menu tree | 34.1 | 34.7 | 0.98× | 11.5 | 10.2 | 1.13× |
| overlays | open popover | 16.7 | 15.6 | 1.07× | 10.5 | 10.4 | 1.01× |
| overlays | close popover | 17.6 | 17.3 | 1.02× | 4.2 | 4.1 | 1.02× |
| overlays | accordion expand | 15.1 | 14.7 | 1.03× | 7.4 | 6.5 | 1.14× |
| overlays | accordion collapse | 15.2 | 14.9 | 1.02× | 6.3 | 5.4 | 1.18× |
| overlays | unmount | 2.4 | 1.9 | 1.23× | 2.0 | 2.1 | 0.96× |

## Memory (CPU 1x runs)

| scenario | when | React heap MB | Solid heap MB | React nodes | Solid nodes | React listeners | Solid listeners |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | plain ×300 (added) | 0.2 | 0.2 | 1201 | 1201 | 0.0 | 30.0 |
| micro | plain ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | button ×300 (added) | 0.8 | 1.3 | 1201 | 1201 | 300 | 30.0 |
| micro | button ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | checkbox ×300 (added) | 3.2 | 4.9 | 1501 | 1501 | 900 | 1230 |
| micro | checkbox ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | switch ×300 (added) | 2.4 | 3.1 | 1201 | 1201 | 900 | 1230 |
| micro | switch ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | progress ×300 (added) | 0.9 | 1.8 | 1801 | 1801 | 0.0 | 30.0 |
| micro | progress ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | numberfield ×300 (added) | 6.7 | 8.4 | 5401 | 5401 | 1200 | 2730 |
| micro | numberfield ×300 (retained after unmount) | -0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | tooltip ×300 (added) | 6.0 | 8.9 | 1201 | 1201 | 1200 | 1830 |
| micro | tooltip ×300 (retained after unmount) | 0.0 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | popover ×300 (added) | 6.3 | 9.3 | 1201 | 1501 | 300 | 330 |
| micro | popover ×300 (retained after unmount) | 0.0 | -0.1 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | menu ×300 (added) | 13.3 | 19.1 | 1201 | 1201 | 300 | 630 |
| micro | menu ×300 (retained after unmount) | 0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | select ×300 (added) | 24.2 | 19.3 | 1501 | 1801 | 600 | 1830 |
| micro | select ×300 (retained after unmount) | 0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | after unmount (1st) | 3.5 | 3.7 | 20.0 | 92.0 | 158 | 13.0 |
| micro | after unmount (last) | 3.8 | 3.9 | 20.0 | 92.0 | 158 | 13.0 |
| table | mounted | 64.9 | 73.1 | 26004 | 15155 | 9620 | 9360 |
| table | after unmount (1st) | 7.2 | 5.9 | 13085 | 135 | 4517 | 26.0 |
| table | after unmount (last) | 7.9 | 7.0 | 13085 | 135 | 4517 | 26.0 |
| combobox | open | 12.0 | 15.7 | 2047 | 2080 | 1496 | 3140 |
| combobox | after unmount (1st) | 5.0 | 4.0 | 4067 | 45.0 | 2320 | 26.0 |
| combobox | after unmount (last) | 5.7 | 4.8 | 4067 | 45.0 | 2320 | 26.0 |
| form | mounted | 7.9 | 8.5 | 1940 | 1266 | 837 | 627 |
| form | after unmount (1st) | 4.7 | 4.8 | 1000 | 145 | 498 | 26.0 |
| form | after unmount (last) | 5.1 | 5.2 | 1000 | 145 | 498 | 26.0 |
| overlays | after unmount (1st) | 5.1 | 5.2 | 20.0 | 98.0 | 314 | 26.0 |
| overlays | after unmount (last) | 5.7 | 6.0 | 20.0 | 98.0 | 314 | 26.0 |

## Boot

| framework | CPU | ready at ms | script ms | heap MB |
|---|--:|--:|--:|--:|
| react | 1x | 25.6 | 11.5 | 1.7 |
| react | 4x | 65.1 | 44.6 | 1.7 |
| solid | 1x | 16.3 | 1.3 | 1.6 |
| solid | 4x | 25.3 | 4.6 | 1.6 |

