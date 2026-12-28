# Vágó Takács Gábor Szimulátor 3000

Szóban játszható magyar műveltségi kvíz telefonra. A kérdéseket az app választja, a beszélgetést az OpenAI beszélő modellje viszi.

- `app.js` játékmenet és felület, `elo.js` élő hangkapcsolat, `szerep.js` a játékvezető stílusa és szabályai, `logic.js` a magyar válaszok értelmezése
- `kerdesek.json` a kérdések, `kepek.json` és `kepek/` a képek adatai (forrás: Wikimedia Commons, a szerző és a licenc a képre mutató linken)

Az oldalnak nincs szervere. Minden játékos a saját OpenAI-kulcsát adja meg, ami csak a saját telefonján tárolódik. **Kulcsot soha ne tegyél ebbe a mappába.**
