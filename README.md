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

| Cas                              | Règle                                                                                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordre des lignes et des colonnes | Sans effet. Les colonnes sont appariées par leur en-tête, sans tenir compte des majuscules                                                                                                |
| Clé dupliquée ou vide            | Toutes les lignes concernées, des deux côtés, sont mises à part avec leurs numéros. Une clé de plusieurs colonnes est vide si toutes le sont                                              |
| Nombres                          | Comparés par valeur sur 15 chiffres significatifs, la précision d'Excel. Le format d'affichage ne compte pas                                                                              |
| Dates                            | Comparées par valeur, y compris entre un classeur 1900 et un classeur 1904                                                                                                                |
| Nombre ou date stocké en texte   | Égal à la même valeur (option active par défaut). « 00127 », « 12 kg » et les nombres de plus de 15 chiffres restent des textes                                                           |
| « 1,234 » ou « 02/01/2026 »      | Lu selon la notation prouvée par la colonne, sinon par son fichier, sinon par l'autre fichier. Sans preuve, reste un texte et peut apparaître comme modifié : rien n'est masqué au hasard |
| Espaces et majuscules            | Espaces de début et de fin ignorés par défaut, majuscules prises en compte par défaut. Les deux se règlent                                                                                |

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
  colonnes masquées sont comparées. Dans une fusion, seule la première cellule porte la valeur.
- Une formule enregistrée sans résultat est lue comme vide, avec un avertissement.
- Une version « 1.10 » égale « 1.1 » tant que les nombres en texte sont lus : décochez alors l'option.
  Un montant en texte avec une devise ou un pourcentage reste un texte.
- Entre un classeur et un CSV, `VRAI` ou `true` en texte diffère du booléen d'Excel, et `08:30` en texte diffère
  d'une heure Excel : ces cellules apparaissent comme modifiées.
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
sides with its row number. Numbers are compared by value on 15 significant digits, dates by value across
the 1900 and 1904 calendars. A number or a date stored as text equals the same value (option on by
default), but "00127" stays text. "1,234" and "02/01/2026" are read with the notation proven by the
column, or else by its file, or else by the other file. Without proof they stay text and may show as modified: nothing is hidden by a
guess.

### Privacy

A browser worker reads and compares the files. The page's security policy forbids network connections.
Only the interface language is stored, in `localStorage`.

### Known limits

- 32 MiB and 1.5 million cells (rows × columns) per file. The table above gives the timings measured on
  December 23, 2026.
- The tool compares values, not formulas, colors or comments. Hidden rows and columns are compared. In a
  merged range only the first cell holds the value.
- A formula saved without a result is read as empty, with a warning.
- Version "1.10" equals "1.1" while numbers stored as text are read: clear that option. A text amount with
  a currency or a percent sign stays text.
- Between a workbook and a CSV, `TRUE` stored as text differs from an Excel boolean, and `08:30` stored as text
  differs from an Excel time: these cells show as modified.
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
