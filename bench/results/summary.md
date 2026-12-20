# Results (2026-12-20T11:35:04.168Z, Chromium 159.0.8154.6)

## CPU 1x

| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | mount ×300: plain | 3.0 | 3.2 | 0.97× | 3.5 | 3.5 | 0.99× |
| micro | unmount ×300: plain | 0.6 | 0.5 | 1.20× | 1.0 | 0.9 | 1.08× |
| micro | mount ×300: button | 4.7 | 11.3 | 0.41× | 5.0 | 10.9 | 0.46× |
| micro | unmount ×300: button | 0.7 | 1.0 | 0.74× | 1.1 | 1.4 | 0.78× |
| micro | mount ×300: checkbox | 14.9 | 34.0 | 0.44× | 14.5 | 33.1 | 0.44× |
| micro | unmount ×300: checkbox | 1.3 | 2.5 | 0.52× | 1.7 | 3.0 | 0.57× |
| micro | mount ×300: switch | 12.4 | 28.3 | 0.44× | 12.2 | 27.4 | 0.44× |
| micro | unmount ×300: switch | 1.1 | 2.0 | 0.55× | 1.5 | 2.5 | 0.60× |
| micro | mount ×300: progress | 8.1 | 17.6 | 0.46× | 8.5 | 16.9 | 0.50× |
| micro | unmount ×300: progress | 1.0 | 1.7 | 0.59× | 1.5 | 2.1 | 0.68× |
| micro | mount ×300: numberfield | 27.9 | 54.4 | 0.51× | 27.1 | 53.8 | 0.50× |
| micro | unmount ×300: numberfield | 2.5 | 4.2 | 0.61× | 3.0 | 4.7 | 0.64× |
| micro | mount ×300: tooltip | 11.2 | 24.8 | 0.45× | 11.1 | 23.5 | 0.47× |
| micro | unmount ×300: tooltip | 1.9 | 4.3 | 0.44× | 2.3 | 4.8 | 0.49× |
| micro | mount ×300: popover | 11.5 | 26.5 | 0.43× | 12.1 | 26.7 | 0.45× |
| micro | unmount ×300: popover | 2.0 | 4.0 | 0.49× | 2.4 | 4.5 | 0.53× |
| micro | mount ×300: menu | 19.2 | 45.0 | 0.43× | 18.7 | 42.9 | 0.44× |
| micro | unmount ×300: menu | 3.5 | 7.2 | 0.48× | 3.9 | 7.8 | 0.50× |
| micro | mount ×300: select | 41.1 | 52.3 | 0.79× | 49.6 | 50.4 | 0.98× |
| micro | unmount ×300: select | 4.9 | 9.0 | 0.55× | 5.4 | 9.4 | 0.57× |
| table | mount (cold, 1st) | 189 | 315 | 0.60× | 185 | 291 | 0.64× |
| table | mount | 155 | 244 | 0.63× | 150 | 267 | 0.56× |
| table | select all | 74.7 | 30.9 | 2.42× | 78.4 | 41.2 | 1.90× |
| table | deselect all | 76.6 | 32.3 | 2.37× | 81.8 | 37.2 | 2.20× |
| table | toggle row checkbox | 15.4 | 14.3 | 1.08× | 18.9 | 19.3 | 0.98× |
| table | update every 10th row | 19.9 | 18.7 | 1.07× | 16.7 | 12.0 | 1.39× |
| table | open select | 29.9 | 26.6 | 1.13× | 32.2 | 34.0 | 0.95× |
| table | close select | 39.7 | 39.1 | 1.02× | 20.1 | 20.8 | 0.96× |
| table | open menu | 30.5 | 29.9 | 1.02× | 30.6 | 31.1 | 0.98× |
| table | close menu | 39.1 | 38.8 | 1.01× | 22.1 | 21.1 | 1.05× |
| table | show tooltip (hover) | 7.7 | 8.1 | 0.95× | 16.1 | 17.5 | 0.92× |
| table | hide tooltip | 7.1 | 8.6 | 0.82× | 11.9 | 16.4 | 0.72× |
| table | number field increment | 29.5 | 28.8 | 1.03× | 33.1 | 32.0 | 1.03× |
| table | unmount | 37.2 | 50.8 | 0.73× | 37.7 | 50.8 | 0.74× |
| combobox | mount (cold, 1st) | 17.6 | 15.2 | 1.15× | 15.3 | 16.0 | 0.96× |
| combobox | mount | 15.7 | 17.5 | 0.89× | 7.4 | 4.4 | 1.66× |
| combobox | open (1000 items) | 44.2 | 71.5 | 0.62× | 34.5 | 71.2 | 0.48× |
| combobox | type to filter | 8.0 | 14.7 | 0.55× | 8.5 | 8.8 | 0.97× |
| combobox | clear filter (restore 1000) | 31.5 | 63.2 | 0.50× | 30.9 | 61.8 | 0.50× |
| combobox | arrow down | 14.5 | 14.3 | 1.01× | 8.5 | 5.1 | 1.65× |
| combobox | select with Enter (close) | 32.7 | 30.2 | 1.08× | 34.3 | 25.6 | 1.34× |
| combobox | close with Escape | 17.8 | 30.0 | 0.59× | 9.0 | 8.6 | 1.05× |
| combobox | unmount | 16.8 | 16.3 | 1.03× | 2.7 | 1.6 | 1.71× |
| form | mount (cold, 1st) | 41.8 | 56.0 | 0.75× | 39.9 | 54.1 | 0.74× |
| form | mount | 29.1 | 41.5 | 0.70× | 29.8 | 42.1 | 0.71× |
| form | keystroke in field | 15.7 | 16.1 | 0.98× | 10.0 | 7.9 | 1.26× |
| form | slider ArrowRight | 15.9 | 16.2 | 0.98× | 10.0 | 8.0 | 1.24× |
| form | radio change | 13.8 | 14.2 | 0.98× | 18.1 | 16.5 | 1.09× |
| form | switch tab (remount panel) | 26.4 | 37.2 | 0.71× | 29.3 | 39.5 | 0.74× |
| form | submit (validate, show errors) | 16.0 | 15.9 | 1.01× | 21.4 | 22.1 | 0.97× |
| form | unmount | 16.6 | 16.4 | 1.01× | 4.6 | 7.2 | 0.64× |
| overlays | mount (cold, 1st) | 17.7 | 19.8 | 0.90× | 15.2 | 19.9 | 0.76× |
| overlays | mount | 16.9 | 16.2 | 1.05× | 10.2 | 15.7 | 0.65× |
| overlays | open dialog (40 switches) | 15.7 | 18.6 | 0.84× | 19.6 | 23.4 | 0.83× |
| overlays | close dialog | 32.4 | 32.9 | 0.98× | 5.8 | 5.3 | 1.11× |
| overlays | open menu | 30.7 | 31.4 | 0.98× | 18.5 | 15.9 | 1.16× |
| overlays | open submenu (ArrowRight) | 17.3 | 16.8 | 1.03× | 14.1 | 13.2 | 1.07× |
| overlays | close menu tree | 30.2 | 30.9 | 0.98× | 14.7 | 11.8 | 1.25× |
| overlays | open popover | 15.2 | 14.9 | 1.02× | 15.4 | 12.6 | 1.22× |
| overlays | close popover | 13.3 | 31.1 | 0.43× | 7.3 | 6.6 | 1.12× |
| overlays | accordion expand | 13.5 | 14.2 | 0.96× | 11.9 | 10.0 | 1.20× |
| overlays | accordion collapse | 13.8 | 14.0 | 0.99× | 10.6 | 9.3 | 1.14× |
| overlays | unmount | 14.8 | 14.8 | 1.00× | 4.2 | 4.2 | 1.00× |

## CPU 4x

| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | mount ×300: plain | 11.8 | 12.6 | 0.94× | 13.0 | 12.8 | 1.02× |
| micro | unmount ×300: plain | 2.1 | 1.8 | 1.17× | 3.0 | 2.6 | 1.17× |
| micro | mount ×300: button | 17.3 | 40.8 | 0.42× | 18.0 | 41.7 | 0.43× |
| micro | unmount ×300: button | 2.8 | 3.7 | 0.77× | 3.3 | 4.5 | 0.73× |
| micro | mount ×300: checkbox | 55.6 | 129 | 0.43× | 56.3 | 130 | 0.43× |
| micro | unmount ×300: checkbox | 5.8 | 10.9 | 0.53× | 5.7 | 11.5 | 0.49× |
| micro | mount ×300: switch | 44.9 | 108 | 0.41× | 45.7 | 109 | 0.42× |
| micro | unmount ×300: switch | 4.3 | 8.4 | 0.52× | 4.9 | 9.1 | 0.54× |
| micro | mount ×300: progress | 31.1 | 65.3 | 0.48× | 32.0 | 66.1 | 0.48× |
| micro | unmount ×300: progress | 4.3 | 6.7 | 0.65× | 4.7 | 7.5 | 0.63× |
| micro | mount ×300: numberfield | 107 | 215 | 0.50× | 107 | 232 | 0.46× |
| micro | unmount ×300: numberfield | 10.7 | 17.4 | 0.61× | 11.4 | 18.1 | 0.63× |
| micro | mount ×300: tooltip | 41.0 | 92.3 | 0.44× | 41.7 | 93.0 | 0.45× |
| micro | unmount ×300: tooltip | 8.2 | 17.7 | 0.46× | 8.8 | 18.5 | 0.47× |
| micro | mount ×300: popover | 42.8 | 99.4 | 0.43× | 44.9 | 102 | 0.44× |
| micro | unmount ×300: popover | 8.3 | 17.5 | 0.47× | 9.0 | 18.5 | 0.49× |
| micro | mount ×300: menu | 72.2 | 163 | 0.44× | 73.1 | 178 | 0.41× |
| micro | unmount ×300: menu | 14.4 | 29.9 | 0.48× | 15.1 | 31.4 | 0.48× |
| micro | mount ×300: select | 160 | 195 | 0.82× | 175 | 214 | 0.82× |
| micro | unmount ×300: select | 21.7 | 37.2 | 0.58× | 22.3 | 38.4 | 0.58× |
| table | mount (cold, 1st) | 719 | 1160 | 0.62× | 726 | 1162 | 0.63× |
| table | mount | 548 | 982 | 0.56× | 557 | 989 | 0.56× |
| table | select all | 313 | 122 | 2.58× | 335 | 159 | 2.11× |
| table | deselect all | 308 | 119 | 2.60× | 324 | 135 | 2.40× |
| table | toggle row checkbox | 28.1 | 22.2 | 1.27× | 49.4 | 37.7 | 1.31× |
| table | update every 10th row | 44.8 | 27.4 | 1.63× | 45.2 | 21.1 | 2.14× |
| table | open select | 45.1 | 40.2 | 1.12× | 73.9 | 68.5 | 1.08× |
| table | close select | 54.0 | 29.6 | 1.83× | 52.7 | 49.8 | 1.06× |
| table | open menu | 46.6 | 44.7 | 1.04× | 73.3 | 67.3 | 1.09× |
| table | close menu | 51.7 | 30.5 | 1.69× | 54.9 | 47.8 | 1.15× |
| table | show tooltip (hover) | 17.3 | 15.7 | 1.10× | 32.4 | 28.3 | 1.15× |
| table | hide tooltip | 14.9 | 13.5 | 1.11× | 22.7 | 20.1 | 1.13× |
| table | number field increment | 73.8 | 67.4 | 1.09× | 91.1 | 86.0 | 1.06× |
| table | unmount | 110 | 169 | 0.65× | 111 | 170 | 0.65× |
| combobox | mount (cold, 1st) | 58.8 | 60.3 | 0.97× | 60.1 | 62.7 | 0.96× |
| combobox | mount | 6.2 | 19.5 | 0.32× | 6.6 | 8.7 | 0.76× |
| combobox | open (1000 items) | 75.5 | 160 | 0.47× | 72.4 | 182 | 0.40× |
| combobox | type to filter | 25.8 | 27.0 | 0.96× | 27.0 | 27.8 | 0.97× |
| combobox | clear filter (restore 1000) | 79.2 | 188 | 0.42× | 80.4 | 188 | 0.43× |
| combobox | arrow down | 16.8 | 7.0 | 2.40× | 6.9 | 5.7 | 1.21× |
| combobox | select with Enter (close) | 59.4 | 34.2 | 1.74× | 64.0 | 33.8 | 1.90× |
| combobox | close with Escape | 21.2 | 35.7 | 0.59× | 21.0 | 27.5 | 0.77× |
| combobox | unmount | 1.8 | 16.4 | 0.11× | 2.3 | 1.8 | 1.26× |
| form | mount (cold, 1st) | 161 | 218 | 0.74× | 162 | 219 | 0.74× |
| form | mount | 43.8 | 78.3 | 0.56× | 44.3 | 79.2 | 0.56× |
| form | keystroke in field | 7.2 | 5.0 | 1.44× | 7.8 | 5.6 | 1.41× |
| form | slider ArrowRight | 8.3 | 5.5 | 1.53× | 7.3 | 5.6 | 1.30× |
| form | radio change | 15.9 | 15.9 | 1.00× | 15.8 | 13.0 | 1.21× |
| form | switch tab (remount panel) | 61.3 | 100 | 0.61× | 70.0 | 114 | 0.62× |
| form | submit (validate, show errors) | 16.3 | 16.3 | 1.00× | 22.2 | 22.6 | 0.98× |
| form | unmount | 6.9 | 17.5 | 0.39× | 7.1 | 12.4 | 0.58× |
| overlays | mount (cold, 1st) | 62.8 | 78.5 | 0.80× | 63.4 | 79.9 | 0.79× |
| overlays | mount | 9.1 | 20.0 | 0.45× | 9.9 | 20.2 | 0.49× |
| overlays | open dialog (40 switches) | 18.2 | 27.3 | 0.67× | 23.6 | 33.5 | 0.71× |
| overlays | close dialog | 18.5 | 18.3 | 1.02× | 7.9 | 8.6 | 0.92× |
| overlays | open menu | 32.3 | 32.7 | 0.99× | 18.4 | 23.1 | 0.80× |
| overlays | open submenu (ArrowRight) | 12.8 | 14.0 | 0.91× | 12.9 | 15.2 | 0.85× |
| overlays | close menu tree | 34.6 | 34.5 | 1.00× | 14.6 | 14.6 | 1.00× |
| overlays | open popover | 16.6 | 15.8 | 1.05× | 13.5 | 15.3 | 0.88× |
| overlays | close popover | 17.3 | 17.1 | 1.01× | 6.0 | 7.3 | 0.82× |
| overlays | accordion expand | 15.0 | 15.1 | 1.00× | 8.9 | 11.1 | 0.81× |
| overlays | accordion collapse | 14.6 | 14.7 | 0.99× | 8.0 | 10.0 | 0.81× |
| overlays | unmount | 2.5 | 17.3 | 0.14× | 2.9 | 3.4 | 0.86× |

## Memory (CPU 1x runs)

| scenario | when | React heap MB | Solid heap MB | React nodes | Solid nodes | React listeners | Solid listeners |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | plain ×300 (added) | 0.2 | 0.1 | 1201 | 1201 | 0.0 | 30.0 |
| micro | plain ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | button ×300 (added) | 0.8 | 3.0 | 1201 | 1201 | 300 | 30.0 |
| micro | button ×300 (retained after unmount) | 0.0 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | checkbox ×300 (added) | 3.2 | 10.6 | 1501 | 1801 | 900 | 1230 |
| micro | checkbox ×300 (retained after unmount) | 0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | switch ×300 (added) | 2.4 | 8.4 | 1201 | 1501 | 900 | 1230 |
| micro | switch ×300 (retained after unmount) | 0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | progress ×300 (added) | 0.9 | 5.5 | 1801 | 1801 | 0.0 | 30.0 |
| micro | progress ×300 (retained after unmount) | 0.0 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | numberfield ×300 (added) | 6.7 | 18.4 | 5401 | 5401 | 1200 | 2730 |
| micro | numberfield ×300 (retained after unmount) | -0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | tooltip ×300 (added) | 6.0 | 13.2 | 1201 | 1201 | 1200 | 1530 |
| micro | tooltip ×300 (retained after unmount) | 0.0 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | popover ×300 (added) | 6.3 | 13.8 | 1201 | 1501 | 300 | 30.0 |
| micro | popover ×300 (retained after unmount) | 0.0 | -0.1 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | menu ×300 (added) | 13.3 | 24.4 | 1201 | 1201 | 300 | 630 |
| micro | menu ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | select ×300 (added) | 24.2 | 25.0 | 1501 | 1801 | 600 | 1830 |
| micro | select ×300 (retained after unmount) | 0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | after unmount (1st) | 3.5 | 3.6 | 20.0 | 46.0 | 158 | 13.0 |
| micro | after unmount (last) | 3.8 | 3.8 | 20.0 | 46.0 | 158 | 13.0 |
| table | mounted | 64.9 | 112 | 26004 | 15701 | 9620 | 9060 |
| table | after unmount (1st) | 7.2 | 5.8 | 13085 | 80.0 | 4517 | 26.0 |
| table | after unmount (last) | 8.0 | 7.0 | 13085 | 80.0 | 4517 | 26.0 |
| combobox | open | 12.0 | 21.6 | 2047 | 2071 | 1496 | 2124 |
| combobox | after unmount (1st) | 5.0 | 4.1 | 4067 | 36.0 | 2320 | 26.0 |
| combobox | after unmount (last) | 5.7 | 4.9 | 4067 | 36.0 | 2320 | 26.0 |
| form | mounted | 7.9 | 10.6 | 1940 | 1234 | 837 | 625 |
| form | after unmount (1st) | 4.7 | 4.4 | 1000 | 65.0 | 498 | 26.0 |
| form | after unmount (last) | 5.1 | 4.7 | 1000 | 65.0 | 498 | 26.0 |
| overlays | after unmount (1st) | 5.1 | 5.1 | 20.0 | 44.0 | 314 | 26.0 |
| overlays | after unmount (last) | 5.7 | 5.8 | 20.0 | 44.0 | 314 | 26.0 |

## Boot

| framework | CPU | ready at ms | script ms | heap MB |
|---|--:|--:|--:|--:|
| react | 1x | 23.9 | 10.6 | 1.7 |
| react | 4x | 65.2 | 44.7 | 1.7 |
| solid | 1x | 13.7 | 1.0 | 1.6 |
| solid | 4x | 24.3 | 4.1 | 1.6 |

