# Results (2026-12-21T11:45:15.328Z, Chromium 159.0.8154.6)

## CPU 1x

| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | mount ×300: plain | 3.1 | 3.0 | 1.02× | 3.6 | 3.5 | 1.04× |
| micro | unmount ×300: plain | 0.6 | 0.5 | 1.33× | 1.1 | 0.9 | 1.22× |
| micro | mount ×300: button | 4.7 | 5.3 | 0.90× | 5.0 | 5.4 | 0.91× |
| micro | unmount ×300: button | 0.7 | 0.8 | 0.93× | 1.1 | 1.2 | 0.92× |
| micro | mount ×300: checkbox | 15.0 | 13.8 | 1.09× | 14.8 | 13.6 | 1.08× |
| micro | unmount ×300: checkbox | 1.3 | 1.2 | 1.08× | 1.7 | 1.6 | 1.07× |
| micro | mount ×300: switch | 12.2 | 10.0 | 1.21× | 11.8 | 10.2 | 1.15× |
| micro | unmount ×300: switch | 1.1 | 0.9 | 1.22× | 1.5 | 1.3 | 1.11× |
| micro | mount ×300: progress | 8.1 | 9.3 | 0.86× | 8.4 | 9.5 | 0.89× |
| micro | unmount ×300: progress | 1.0 | 0.9 | 1.11× | 1.5 | 1.3 | 1.15× |
| micro | mount ×300: numberfield | 29.2 | 28.4 | 1.03× | 28.6 | 27.6 | 1.04× |
| micro | unmount ×300: numberfield | 2.9 | 2.6 | 1.12× | 3.3 | 3.2 | 1.03× |
| micro | mount ×300: tooltip | 11.9 | 16.3 | 0.73× | 11.6 | 15.8 | 0.74× |
| micro | unmount ×300: tooltip | 2.1 | 3.1 | 0.68× | 2.5 | 3.7 | 0.67× |
| micro | mount ×300: popover | 11.9 | 16.1 | 0.74× | 12.5 | 15.9 | 0.79× |
| micro | unmount ×300: popover | 2.2 | 2.8 | 0.79× | 2.6 | 3.4 | 0.76× |
| micro | mount ×300: menu | 19.9 | 29.8 | 0.67× | 19.3 | 28.5 | 0.68× |
| micro | unmount ×300: menu | 3.8 | 5.1 | 0.75× | 4.3 | 5.9 | 0.72× |
| micro | mount ×300: select | 43.5 | 42.1 | 1.03× | 53.0 | 40.9 | 1.30× |
| micro | unmount ×300: select | 5.4 | 7.5 | 0.72× | 5.8 | 8.1 | 0.72× |
| table | mount (cold, 1st) | 197 | 216 | 0.91× | 195 | 203 | 0.96× |
| table | mount | 191 | 173 | 1.10× | 184 | 189 | 0.97× |
| table | select all | 74.7 | 17.7 | 4.23× | 78.8 | 26.7 | 2.95× |
| table | deselect all | 84.6 | 23.1 | 3.67× | 89.5 | 28.7 | 3.12× |
| table | toggle row checkbox | 15.5 | 14.2 | 1.09× | 22.0 | 22.4 | 0.98× |
| table | update every 10th row | 21.3 | 20.9 | 1.02× | 20.6 | 13.8 | 1.50× |
| table | open select | 30.1 | 27.7 | 1.09× | 36.7 | 38.5 | 0.95× |
| table | close select | 42.6 | 43.4 | 0.98× | 25.3 | 27.4 | 0.92× |
| table | open menu | 31.7 | 30.9 | 1.02× | 35.3 | 35.8 | 0.99× |
| table | close menu | 42.4 | 42.8 | 0.99× | 26.4 | 26.6 | 0.99× |
| table | show tooltip (hover) | 9.0 | 9.1 | 0.99× | 19.1 | 19.2 | 1.00× |
| table | hide tooltip | 8.6 | 9.1 | 0.95× | 14.5 | 17.7 | 0.82× |
| table | number field increment | 31.0 | 30.7 | 1.01× | 37.2 | 37.0 | 1.01× |
| table | unmount | 51.5 | 50.7 | 1.02× | 52.1 | 52.0 | 1.00× |
| combobox | mount (cold, 1st) | 17.9 | 14.5 | 1.23× | 17.4 | 15.1 | 1.15× |
| combobox | mount | 15.6 | 15.3 | 1.01× | 8.4 | 7.3 | 1.15× |
| combobox | open (1000 items) | 46.7 | 58.2 | 0.80× | 42.6 | 53.4 | 0.80× |
| combobox | type to filter | 17.3 | 17.0 | 1.02× | 11.6 | 7.5 | 1.54× |
| combobox | clear filter (restore 1000) | 36.4 | 40.2 | 0.90× | 37.0 | 38.6 | 0.96× |
| combobox | arrow down | 13.0 | 13.2 | 0.99× | 10.6 | 9.8 | 1.08× |
| combobox | select with Enter (close) | 36.0 | 29.2 | 1.23× | 39.5 | 22.9 | 1.72× |
| combobox | close with Escape | 33.1 | 32.2 | 1.03× | 12.6 | 12.5 | 1.01× |
| combobox | unmount | 16.1 | 16.1 | 0.99× | 3.1 | 2.9 | 1.08× |
| form | mount (cold, 1st) | 49.1 | 48.2 | 1.02× | 48.1 | 46.7 | 1.03× |
| form | mount | 23.5 | 23.4 | 1.00× | 24.4 | 24.1 | 1.01× |
| form | keystroke in field | 16.1 | 16.8 | 0.96× | 7.7 | 4.8 | 1.60× |
| form | slider ArrowRight | 16.1 | 16.2 | 0.99× | 8.8 | 5.0 | 1.75× |
| form | radio change | 14.4 | 15.6 | 0.92× | 19.4 | 11.5 | 1.68× |
| form | switch tab (remount panel) | 27.5 | 23.3 | 1.18× | 31.5 | 27.4 | 1.15× |
| form | submit (validate, show errors) | 16.0 | 15.7 | 1.02× | 19.3 | 15.9 | 1.21× |
| form | unmount | 16.3 | 15.9 | 1.03× | 5.3 | 4.9 | 1.07× |
| overlays | mount (cold, 1st) | 21.0 | 17.2 | 1.22× | 16.8 | 18.0 | 0.93× |
| overlays | mount | 17.0 | 15.8 | 1.07× | 10.6 | 11.0 | 0.97× |
| overlays | open dialog (40 switches) | 15.6 | 15.1 | 1.03× | 21.7 | 21.1 | 1.03× |
| overlays | close dialog | 31.8 | 31.3 | 1.02× | 7.1 | 7.3 | 0.97× |
| overlays | open menu | 30.9 | 31.1 | 0.99× | 21.5 | 22.1 | 0.97× |
| overlays | open submenu (ArrowRight) | 18.4 | 17.0 | 1.08× | 16.3 | 15.4 | 1.06× |
| overlays | close menu tree | 30.2 | 30.7 | 0.99× | 16.7 | 13.3 | 1.26× |
| overlays | open popover | 15.5 | 14.7 | 1.05× | 16.6 | 16.7 | 0.99× |
| overlays | close popover | 13.6 | 29.8 | 0.46× | 8.1 | 8.7 | 0.93× |
| overlays | accordion expand | 13.9 | 13.6 | 1.02× | 13.3 | 11.8 | 1.13× |
| overlays | accordion collapse | 13.3 | 13.8 | 0.97× | 11.6 | 10.1 | 1.15× |
| overlays | unmount | 14.7 | 14.5 | 1.02× | 4.8 | 4.5 | 1.06× |

## CPU 4x

| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | mount ×300: plain | 12.0 | 12.3 | 0.98× | 12.7 | 13.3 | 0.96× |
| micro | unmount ×300: plain | 2.4 | 2.0 | 1.20× | 2.9 | 2.5 | 1.16× |
| micro | mount ×300: button | 17.2 | 20.1 | 0.86× | 18.0 | 20.5 | 0.88× |
| micro | unmount ×300: button | 2.6 | 2.6 | 1.00× | 3.3 | 3.3 | 1.01× |
| micro | mount ×300: checkbox | 56.9 | 51.6 | 1.10× | 57.4 | 52.6 | 1.09× |
| micro | unmount ×300: checkbox | 5.2 | 4.8 | 1.08× | 5.9 | 5.5 | 1.08× |
| micro | mount ×300: switch | 46.6 | 38.0 | 1.23× | 47.8 | 40.2 | 1.19× |
| micro | unmount ×300: switch | 5.0 | 3.6 | 1.37× | 5.1 | 4.5 | 1.14× |
| micro | mount ×300: progress | 30.9 | 36.1 | 0.85× | 32.0 | 37.0 | 0.87× |
| micro | unmount ×300: progress | 4.7 | 3.3 | 1.42× | 4.8 | 4.4 | 1.09× |
| micro | mount ×300: numberfield | 110 | 107 | 1.03× | 110 | 107 | 1.03× |
| micro | unmount ×300: numberfield | 12.3 | 9.8 | 1.26× | 12.0 | 10.6 | 1.13× |
| micro | mount ×300: tooltip | 41.8 | 60.6 | 0.69× | 42.7 | 60.9 | 0.70× |
| micro | unmount ×300: tooltip | 8.3 | 13.1 | 0.64× | 8.9 | 14.1 | 0.63× |
| micro | mount ×300: popover | 45.4 | 59.1 | 0.77× | 47.7 | 60.6 | 0.79× |
| micro | unmount ×300: popover | 8.7 | 11.8 | 0.73× | 9.3 | 12.7 | 0.73× |
| micro | mount ×300: menu | 73.5 | 108 | 0.68× | 73.8 | 109 | 0.68× |
| micro | unmount ×300: menu | 14.2 | 19.8 | 0.72× | 15.0 | 21.6 | 0.69× |
| micro | mount ×300: select | 161 | 152 | 1.06× | 177 | 153 | 1.16× |
| micro | unmount ×300: select | 21.4 | 29.4 | 0.73× | 22.0 | 30.6 | 0.72× |
| table | mount (cold, 1st) | 752 | 798 | 0.94× | 759 | 800 | 0.95× |
| table | mount | 575 | 641 | 0.90× | 577 | 650 | 0.89× |
| table | select all | 324 | 68.7 | 4.71× | 344 | 103 | 3.35× |
| table | deselect all | 315 | 73.5 | 4.29× | 331 | 93.1 | 3.56× |
| table | toggle row checkbox | 31.4 | 22.9 | 1.37× | 57.4 | 41.6 | 1.38× |
| table | update every 10th row | 47.0 | 27.2 | 1.73× | 47.6 | 23.2 | 2.05× |
| table | open select | 47.5 | 42.9 | 1.11× | 77.9 | 72.6 | 1.07× |
| table | close select | 57.3 | 53.0 | 1.08× | 56.2 | 52.0 | 1.08× |
| table | open menu | 48.4 | 46.1 | 1.05× | 77.2 | 73.3 | 1.05× |
| table | close menu | 52.4 | 50.0 | 1.05× | 55.9 | 50.3 | 1.11× |
| table | show tooltip (hover) | 18.5 | 18.1 | 1.02× | 34.9 | 36.1 | 0.97× |
| table | hide tooltip | 16.7 | 15.8 | 1.06× | 26.2 | 27.4 | 0.96× |
| table | number field increment | 77.0 | 73.5 | 1.05× | 95.0 | 94.6 | 1.00× |
| table | unmount | 115 | 133 | 0.86× | 115 | 134 | 0.86× |
| combobox | mount (cold, 1st) | 63.1 | 58.8 | 1.07× | 64.2 | 60.4 | 1.06× |
| combobox | mount | 7.7 | 19.0 | 0.41× | 7.9 | 7.5 | 1.06× |
| combobox | open (1000 items) | 80.6 | 101 | 0.80× | 79.7 | 105 | 0.76× |
| combobox | type to filter | 27.1 | 20.3 | 1.33× | 27.8 | 21.3 | 1.30× |
| combobox | clear filter (restore 1000) | 85.8 | 93.8 | 0.92× | 87.8 | 94.8 | 0.93× |
| combobox | arrow down | 17.4 | 17.2 | 1.01× | 8.1 | 7.6 | 1.07× |
| combobox | select with Enter (close) | 61.3 | 29.8 | 2.06× | 67.0 | 29.2 | 2.29× |
| combobox | close with Escape | 21.8 | 22.3 | 0.98× | 21.2 | 23.4 | 0.91× |
| combobox | unmount | 2.9 | 17.1 | 0.17× | 2.7 | 2.8 | 0.97× |
| form | mount (cold, 1st) | 171 | 192 | 0.89× | 173 | 193 | 0.90× |
| form | mount | 47.3 | 57.7 | 0.82× | 48.1 | 58.7 | 0.82× |
| form | keystroke in field | 10.2 | 16.5 | 0.62× | 9.4 | 7.3 | 1.29× |
| form | slider ArrowRight | 8.5 | 7.7 | 1.11× | 7.6 | 7.0 | 1.09× |
| form | radio change | 16.4 | 16.0 | 1.03× | 16.7 | 17.0 | 0.98× |
| form | switch tab (remount panel) | 62.6 | 73.9 | 0.85× | 75.0 | 83.0 | 0.90× |
| form | submit (validate, show errors) | 17.2 | 16.6 | 1.03× | 23.5 | 23.8 | 0.99× |
| form | unmount | 7.2 | 18.1 | 0.40× | 7.9 | 7.9 | 1.00× |
| overlays | mount (cold, 1st) | 61.3 | 66.0 | 0.93× | 62.6 | 68.5 | 0.91× |
| overlays | mount | 15.1 | 20.1 | 0.75× | 10.6 | 10.3 | 1.03× |
| overlays | open dialog (40 switches) | 18.8 | 17.9 | 1.05× | 23.9 | 23.8 | 1.00× |
| overlays | close dialog | 33.4 | 32.4 | 1.03× | 8.9 | 6.8 | 1.31× |
| overlays | open menu | 32.5 | 32.3 | 1.01× | 22.4 | 18.7 | 1.20× |
| overlays | open submenu (ArrowRight) | 17.4 | 11.8 | 1.46× | 15.3 | 13.3 | 1.15× |
| overlays | close menu tree | 34.0 | 34.4 | 0.99× | 20.1 | 12.8 | 1.57× |
| overlays | open popover | 17.1 | 16.0 | 1.07× | 16.5 | 14.1 | 1.17× |
| overlays | close popover | 16.9 | 17.7 | 0.96× | 7.7 | 6.6 | 1.17× |
| overlays | accordion expand | 15.1 | 15.0 | 1.01× | 11.5 | 8.1 | 1.42× |
| overlays | accordion collapse | 14.8 | 14.8 | 0.99× | 9.3 | 6.6 | 1.40× |
| overlays | unmount | 2.9 | 17.3 | 0.17× | 3.6 | 3.1 | 1.18× |

## Memory (CPU 1x runs)

| scenario | when | React heap MB | Solid heap MB | React nodes | Solid nodes | React listeners | Solid listeners |
|---|---|--:|--:|--:|--:|--:|--:|
| micro | plain ×300 (added) | 0.2 | 0.2 | 1201 | 1201 | 0.0 | 30.0 |
| micro | plain ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | button ×300 (added) | 0.8 | 1.3 | 1201 | 1201 | 300 | 30.0 |
| micro | button ×300 (retained after unmount) | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | checkbox ×300 (added) | 3.2 | 4.9 | 1501 | 1501 | 900 | 1230 |
| micro | checkbox ×300 (retained after unmount) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | switch ×300 (added) | 2.4 | 3.2 | 1201 | 1201 | 900 | 1230 |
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
| micro | select ×300 (added) | 24.2 | 19.4 | 1501 | 1801 | 600 | 1830 |
| micro | select ×300 (retained after unmount) | 0.0 | -0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| micro | after unmount (1st) | 3.5 | 3.7 | 20.0 | 92.0 | 158 | 13.0 |
| micro | after unmount (last) | 3.8 | 3.9 | 20.0 | 92.0 | 158 | 13.0 |
| table | mounted | 64.9 | 73.3 | 26004 | 15155 | 9620 | 9360 |
| table | after unmount (1st) | 7.2 | 5.9 | 13085 | 135 | 4517 | 26.0 |
| table | after unmount (last) | 7.9 | 7.0 | 13085 | 135 | 4517 | 26.0 |
| combobox | open | 12.0 | 15.8 | 2047 | 2080 | 1496 | 3140 |
| combobox | after unmount (1st) | 5.0 | 4.0 | 4067 | 45.0 | 2320 | 26.0 |
| combobox | after unmount (last) | 5.7 | 4.8 | 4067 | 45.0 | 2320 | 26.0 |
| form | mounted | 7.9 | 8.5 | 1940 | 1266 | 837 | 627 |
| form | after unmount (1st) | 4.7 | 4.8 | 1000 | 145 | 498 | 26.0 |
| form | after unmount (last) | 5.1 | 5.1 | 1000 | 145 | 498 | 26.0 |
| overlays | after unmount (1st) | 5.1 | 5.2 | 20.0 | 98.0 | 314 | 26.0 |
| overlays | after unmount (last) | 5.7 | 6.0 | 20.0 | 98.0 | 314 | 26.0 |

## Boot

| framework | CPU | ready at ms | script ms | heap MB |
|---|--:|--:|--:|--:|
| react | 1x | 27.8 | 11.4 | 1.7 |
| react | 4x | 68.1 | 47.0 | 1.7 |
| solid | 1x | 17.1 | 1.3 | 1.6 |
| solid | 4x | 26.1 | 5.0 | 1.6 |

