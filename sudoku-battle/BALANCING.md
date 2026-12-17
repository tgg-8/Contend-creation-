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

## Ergebnis (`npm run sim 500`, Sieg B = Siegquote des zweiten/schwächeren Spielers)
```
Simulation mit 500 Partien je Zeile

Szenario                                                Sieg B Median 10%–90% Runden Sudokus
durchschnittlich vs. durchschnittlich, Ausgeglichen        46%  12.2m   9.9–14.5m    6.1    0.30
stark vs. stark, beide schwer                              47%  11.0m   8.7–13.1m    6.4    0.17
Anfänger vs. Anfänger, beide leicht                        49%  11.3m   9.7–13.8m    5.7    0.61
stark vs. durchschnittlich (B), Ausgeglichen                0%   5.2m    4.2–6.3m    3.7    0.01
stark vs. durchschnittlich (B), Leichter Vorteil           43%  11.4m   9.2–13.0m    6.2    0.24
stark vs. durchschnittlich (B), Großer Vorteil            100%   7.0m    5.8–8.8m    4.8    0.39
stark vs. Anfänger (B), Ausgeglichen                        0%   4.5m    3.7–5.3m    2.6    0.00
stark vs. Anfänger (B), Leichter Vorteil                    0%   9.4m   7.6–11.5m    3.9    0.00
stark vs. Anfänger (B), Großer Vorteil                     49%  11.0m   9.2–13.0m    6.0    0.48
```

## Was man daraus ablesen kann
- Gleich starke Spieler mit passender Schwierigkeit: ~51 % und ~10–11 Minuten.
- Fähigkeiten: Im Duell gewinnt jedes Monster 46–54 % (gleiches Level für beide, `duel.level`).
  Drachi ist im Duell nur knapp vorn; seine Stärke zeigt sich im Abenteuer über die Seltenheit (`rarities.power`).
- Verlängerung (`combat.overtime`): ab Minute 10 +20 % Schaden pro Minute, damit auch zwei
  Verteidigungs-Monster (Blubb, Wuschel, Kiesel) fertig werden.
- Abenteuer: ~67 % Siege, auch spät (~62 % in Kampf 41–60), ~6 Minuten pro Kampf. Die Anpassung (`adventure.adapt`)
  hält das unabhängig vom Können. Nach 60 Kämpfen: Stufe ~41, Level ~23, ~47 Coins (≈ 15 Kapseln).
- „Leichter Vorteil“ passt, wenn eine Person etwas besser ist (stark vs. durchschnittlich): ~43 %.
- „Großer Vorteil“ passt bei großem Unterschied (stark vs. Anfänger): ~49 %.
  Bei kleinem Unterschied ist er zu stark (dann gewinnt die schwächere Person fast immer).
- Ohne Vorteil gewinnt die schnellere Person fast immer – Sudoku-Tempo entscheidet.
- Die Aufholmechanik (`combat.comeback`) macht Partien knapper; 0 schaltet sie ab.
- Schwierigkeit an das Können anpassen: Zwei Anfänger auf „mittel“ brauchen ~22 Minuten,
  zwei starke Spieler auf „mittel“ nur ~6.
