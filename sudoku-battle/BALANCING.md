# Balancing

Alle Werte stehen in `shared/src/balance.ts`. Nach Änderungen: `npm run sim` (und `npm test`).

## Annahmen der Bots
| Spieler | Sekunden pro Zahl (leicht / mittel / schwer / experte) | Fehlerquote |
|---|---|---|
| stark | 6 / 9 / 15 / 24 | 2–5 % |
| durchschnittlich | 11 / 17 / 30 / 48 | 4–10 % |
| Anfänger | 17 / 30 / 55 / 90 | 7–18 % |

Das sind Schätzungen. Echte Spieldauer kann abweichen – dann `hp` in den Standardwerten anpassen
(mehr Lebenspunkte = längere Partie, ungefähr proportional).

## Ergebnis (`npm run sim 1000`, Sieg B = Siegquote des zweiten/schwächeren Spielers)
```
Simulation mit 1000 Partien je Zeile

Szenario                                                Sieg B Median 10%–90% Runden Sudokus
durchschnittlich vs. durchschnittlich, Ausgeglichen        51%  11.0m   7.4–15.1m    5.6    0.27
stark vs. stark, beide schwer                              51%   9.9m   6.5–14.6m    6.0    0.25
Anfänger vs. Anfänger, beide leicht                        51%  10.8m   7.6–15.1m    5.5    0.45
stark vs. durchschnittlich (B), Ausgeglichen                0%   4.8m    3.5–7.3m    3.7    0.07
stark vs. durchschnittlich (B), Leichter Vorteil           44%  10.4m   7.2–14.6m    5.8    0.26
stark vs. durchschnittlich (B), Großer Vorteil             99%   6.4m   4.6–11.4m    4.8    0.31
stark vs. Anfänger (B), Ausgeglichen                        0%   4.1m    3.1–5.8m    2.4    0.01
stark vs. Anfänger (B), Leichter Vorteil                    0%   8.5m   6.3–12.6m    3.7    0.05
stark vs. Anfänger (B), Großer Vorteil                     42%  10.2m   7.1–14.6m    5.7    0.40

Fähigkeiten im Duell (Siegquote je Monster, gleich starke Spieler)
blubb      47%
glimmi     54%
wuschel    46%
pilzling   48%
schnapp    49%
kiesel     50%
nebi       52%
mondi      50%
drachi     53%

Abenteuer: 60 Kämpfe am Stück je Spieler (Blubb)
Spieler                            Siege 1–10 41–60 Dauer Stufe Level Coins
durchschnittlich, mittel             67%   70%   62%   6.0m    41  23.0    47
stark, schwer                        67%   70%   62%   5.2m    41  23.0    47
Anfänger, leicht                     67%   71%   62%   6.0m    41  23.0    47
Anfänger, mittel                     66%   67%   62%  10.9m    41  23.0    47
```

## Was man daraus ablesen kann
- Gleich starke Spieler mit passender Schwierigkeit: ~51 % und ~10–11 Minuten.
- Fähigkeiten: Im Duell gewinnt jedes Monster 46–54 % (gleiches Level für beide, `duel.level`).
  Drachi ist im Duell nur knapp vorn; seine Stärke zeigt sich im Abenteuer über die Seltenheit (`rarities.power`).
- Verlängerung (`combat.overtime`): ab Minute 10 +20 % Schaden pro Minute, damit auch zwei
  Verteidigungs-Monster (Blubb, Wuschel, Kiesel) fertig werden.
- Abenteuer: ~67 % Siege, auch spät (~62 % in Kampf 41–60), ~6 Minuten pro Kampf. Die Anpassung (`adventure.adapt`)
  hält das unabhängig vom Können. Nach 60 Kämpfen: Stufe ~41, Level ~23, ~47 Coins (≈ 15 Kapseln).
- „Leichter Vorteil“ passt, wenn eine Person etwas besser ist (stark vs. durchschnittlich): ~44 %.
- „Großer Vorteil“ passt bei großem Unterschied (stark vs. Anfänger): ~42 %.
  Bei kleinem Unterschied ist er zu stark (dann gewinnt die schwächere Person fast immer).
- Ohne Vorteil gewinnt die schnellere Person fast immer – Sudoku-Tempo entscheidet.
- Die Aufholmechanik (`combat.comeback`) macht Partien knapper; 0 schaltet sie ab.
- Schwierigkeit an das Können anpassen: Zwei Anfänger auf „mittel“ brauchen ~22 Minuten,
  zwei starke Spieler auf „mittel“ nur ~6.
