# Comparateur Excel

[Version française](#comparateur-excel) · [English version](#excel-compare)

Comparez deux versions d'un tarif, d'un inventaire ou d'un export dans votre navigateur. L'outil est
gratuit et distribué sous [licence MIT](LICENSE).

1. Choisissez l'ancien et le nouveau fichier (`.xlsx`, `.xlsm`, `.xls`, `.csv`), puis la feuille et la
   ligne des en-têtes si besoin. Un exemple fictif se charge en un clic.
2. Vérifiez la clé proposée : une ou plusieurs colonnes qui désignent une seule ligne.
3. Filtrez les lignes ajoutées, supprimées, modifiées ou inchangées.
4. Téléchargez le classeur coloré : résumé, comparaison complète, liste des cellules modifiées, clés à
   vérifier.

### Règles de comparaison

| Cas                               | Règle                                                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordre des lignes et des colonnes  | Sans effet. Les colonnes sont appariées par leur en-tête, sans tenir compte des majuscules, des accents ni de la ponctuation, et la page nomme celles dont l'en-tête est écrit autrement        |
| Clé dupliquée ou vide             | Toutes les lignes concernées, des deux côtés, sont mises à part avec leurs numéros. Une clé de plusieurs colonnes est vide si toutes le sont                                                    |
| Nombres                           | Comparés par valeur sur 15 chiffres significatifs, la précision d'Excel. Le format d'affichage ne compte pas, sauf deux monnaies ou unités différentes, comme 100 € et 100 $                    |
| Dates                             | Comparées par valeur, y compris entre un classeur 1900 et un classeur 1904                                                                                                                      |
| Nombre ou date stocké en texte    | Égal à la même valeur (option active par défaut). « 00127 », « 12 kg » et les nombres de plus de 15 chiffres restent des textes. Une date en texte n'égale jamais un nombre sans format de date |
| « 1,234 » ou « 02/01/2026 »       | Lu selon la notation prouvée par une autre valeur de la même colonne, dans le même fichier. Sans preuve, le texte reste un texte et la page vous demande comment le lire                        |
| Valeur égale, écriture différente | Comptée comme inchangée et annoncée avec un exemple : « 1.1 » et « 1.10 », ou 4,4 et « 4,40 € »                                                                                                 |
| Écritures d'Excel dans un CSV     | « 4,40 € », « 5 % », « 09:30 » et « VRAI » égalent le nombre, l'heure ou la valeur logique du classeur. Deux monnaies affichées différemment ne sont jamais égales                              |
| Espaces et majuscules             | Espaces de début et de fin ignorés par défaut, majuscules prises en compte par défaut. Les deux se règlent                                                                                      |

### Confidentialité

Les fichiers sont lus et comparés dans un worker du navigateur. La politique de sécurité de la page
interdit les connexions réseau. Seule la langue de l'interface est mémorisée, dans `localStorage`.

### Limites connues

- 32 Mio et 1,5 million de cellules (lignes × colonnes) par fichier. Mesure du 23 décembre 2026 dans
  Chromium, deux classeurs XLSX de 20 colonnes, ordre des lignes inversé, 1 % de lignes modifiées :

  | Lignes par fichier | Taille  | Lecture de l'ancien | Lecture du nouveau et comparaison | Export | Plus long blocage de la page |
  | ------------------ | ------- | ------------------- | --------------------------------- | ------ | ---------------------------- |
  | 50 000             | 14,6 Mo | 5,9 s               | 7,5 s                             | 2,3 s  | 51 ms                        |
  | 74 999             | 21,9 Mo | 9,0 s               | 10,0 s                            | 6,2 s  | 56 ms                        |

- L'outil compare des valeurs : ni les formules, ni les couleurs, ni les commentaires. Les lignes et les
  colonnes masquées sont comparées. La valeur d'une cellule fusionnée
  est répétée sur les lignes qu'elle couvre, mais pas sur les colonnes : un CSV du même tableau, où Excel ne l'écrit
  qu'une fois, apparaît donc comme modifié.
- Une formule enregistrée sans résultat est lue comme vide, avec un avertissement.
- Un CSV contient les valeurs telles qu'Excel les affiche : un prix de 4,456 affiché 4,46 € apparaît donc comme
  modifié face au classeur.
- La ligne des en-têtes et la clé proposées sont des estimations : vérifiez-les. La page annonce les lignes
  au-dessus des en-têtes, avec une alerte si elles diffèrent, et les colonnes sans en-tête, qui ne sont pas comparées.
- L'encodage et le séparateur d'un CSV sont devinés. Une première ligne `sep=;` impose le séparateur.
- Un texte de plus de 32 767 caractères est coupé dans l'export et marqué `[...]`. Le résumé et la page disent où.
- Dans l'export, les dates prennent le format court de votre Excel. Un texte qui commence par `=`, `+`,
  `-`, `@` ou un chiffre porte le préfixe apostrophe d'Excel : il ne s'exécute pas. Cette protection se
  perd si vous réenregistrez la feuille en CSV.

### Installation

Node.js 22.12 ou plus récent. `npm ci --ignore-scripts`, `npm run build`, puis `npm run serve:dist` et
ouvrez `http://127.0.0.1:4183/outils/comparateur-excel/app/`. Le dossier `dist/` est statique.
`npm run verify` lance les types, l'analyse, les tests et la compilation, `npm run test:e2e` les tests
dans le navigateur. Serveur lancé, `node scripts/measure.mjs` refait les mesures et
`node scripts/check-excel.mjs` relit un export dans l'Excel installé (Windows). Les règles externes sont
dans [docs/sources.md](docs/sources.md). SheetJS 0.20.3 est fourni dans `vendor/`.

## Excel Compare

Compare two versions of a price list, an inventory or an export in your browser. Free, under the
[MIT license](LICENSE).

1. Choose the old and the new file (`.xlsx`, `.xlsm`, `.xls`, `.csv`), then the sheet and the header row
   if needed. A fictional example loads in one click.
2. Check the suggested key: one or more columns that point to a single row.
3. Filter the rows added, removed, modified or unchanged.
4. Download the colored workbook: summary, full comparison, list of modified cells, keys to check.

The order of rows and columns has no effect. Every row with a duplicate or empty key is set aside on both
sides with its row number. Numbers are compared by value on 15 significant digits, whatever their format unless it prints another currency or unit, dates by value across the 1900 and 1904 calendars. A number or a date stored as text equals the same value (option on by
default), but "00127" stays text, and a date in text never equals a number without a date format. "1,234" and
"02/01/2026" are read with the notation proven by another value of the same column in the same file. Without
proof they stay text and the page asks you how to read them. Equal values written differently, such as "1.1"
and "1.10", count as unchanged and are announced with an example. The amounts, percentages, times and logical
values that Excel writes in a CSV equal those of the workbook, but never across two currencies shown differently.

### Privacy

A browser worker reads and compares the files. The page's security policy forbids network connections.
Only the interface language is stored, in `localStorage`.

### Known limits

- 32 MiB and 1.5 million cells (rows × columns) per file. The table above gives the timings measured on
  December 23, 2026.
- The tool compares values, not formulas, colors or comments. Hidden rows and columns are compared. The value of a merged
  cell is repeated on the rows it covers, but not across columns: a CSV of the same table, where Excel writes it only
  once, therefore appears as modified.
- A formula saved without a result is read as empty, with a warning.
- A CSV holds the values as Excel shows them: a price of 4.456 shown as €4.46 is reported as modified against
  the workbook.
- The suggested header row and key are estimates: check them. The page announces the rows above the headers,
  with a warning when they differ, and the columns without a header, which are not compared.
- The encoding and separator of a CSV are guessed. A first line `sep=;` sets the separator.
- A text above 32,767 characters is cut in the export and marked `[...]`. The summary and the page tell where.
- Exported dates use the short format of your Excel. A text that starts with `=`, `+`, `-`, `@` or a digit
  carries the Excel apostrophe prefix, so it never runs. Saving the sheet again as CSV loses this
  protection.

### Installation

Node.js 22.12 or later. Run `npm ci --ignore-scripts`, `npm run build`, then `npm run serve:dist` and open
`http://127.0.0.1:4183/outils/comparateur-excel/app/`. The `dist/` folder is static.

## À propos / About

Outil conçu et maintenu par
[Kevin Tomas](https://www.custom-digital-services.com/?utm_source=github&utm_medium=readme&utm_campaign=comparateur-excel-local),
freelance Power Platform et IA Microsoft (Custom Digital Services). Version en ligne :
[www.custom-digital-services.com/outils/comparateur-excel](https://www.custom-digital-services.com/outils/comparateur-excel/?utm_source=github&utm_medium=readme&utm_campaign=comparateur-excel-local).

Built and maintained by Kevin Tomas, freelance Power Platform and Microsoft AI consultant (Custom Digital
Services). Try it online:
[www.custom-digital-services.com/en-us/outils/comparateur-excel](https://www.custom-digital-services.com/en-us/outils/comparateur-excel/?utm_source=github&utm_medium=readme&utm_campaign=comparateur-excel-local).

Microsoft et Excel sont des marques du groupe Microsoft. Outil indépendant, sans lien avec Microsoft. /
Microsoft and Excel are trademarks of the Microsoft group of companies. This independent tool is
unaffiliated with Microsoft.
