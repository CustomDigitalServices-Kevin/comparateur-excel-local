# Sources des règles externes

Consultées le 23 décembre 2026.

| Règle utilisée                                                                                                      | Source                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Excel garde 15 chiffres significatifs                                                                               | [Floating-point arithmetic in Excel](https://learn.microsoft.com/troubleshoot/microsoft-365-apps/excel/floating-point-arithmetic-inaccurate-result)                                                      |
| 1 048 576 lignes, 16 384 colonnes, 32 767 caractères par cellule                                                    | [Excel limits](https://learn.microsoft.com/fabric/data-factory/dataflow-gen2-data-destinations-excel-advanced)                                                                                           |
| Le 1er janvier 1900 porte le numéro 1, le 1er janvier 2008 le numéro 39448                                          | [WorksheetFunction.Days360](https://learn.microsoft.com/office/vba/api/excel.worksheetfunction.days360)                                                                                                  |
| 1 462 jours entre les calendriers 1900 et 1904                                                                      | [Date systems in Excel](https://support.microsoft.com/en-us/office/date-systems-in-excel-e7fe7167-48a9-4b96-bb53-5612a800b487)                                                                           |
| Codes des erreurs de cellule (0, 7, 15, 23, 29, 36, 42)                                                             | [TempErr12](https://learn.microsoft.com/office/client-developer/excel/temperr-temperr12)                                                                                                                 |
| `fillId`, `quotePrefix`, remplissage uni porté par `fgColor`                                                        | [CellFormat](https://learn.microsoft.com/dotnet/api/documentformat.openxml.spreadsheet.cellformat), [PatternFill](https://learn.microsoft.com/dotnet/api/documentformat.openxml.spreadsheet.patternfill) |
| Caractères de tête dangereux (`=`, `+`, `-`, `@`, tabulation, retours, variantes pleine chasse), limites du préfixe | [OWASP, CSV Injection](https://community.owasp.org/attacks/CSV_Injection)                                                                                                                                |
| En-têtes ZIP, méthode 8 (Deflate), noms en UTF-8 (bit 11)                                                           | [APPNOTE.TXT, PKWARE](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT)                                                                                                                       |

## Mesuré dans l'Excel installé

- La structure de `styles.xml` (deux premiers remplissages réservés, ordre des éléments, volet figé) vient
  d'un classeur créé puis enregistré par Excel.
- `node scripts/check-excel.mjs` ouvre un export dans Excel par COM et relit les valeurs, les couleurs,
  l'absence de formule et le préfixe apostrophe. Résultat du 23 décembre 2026 : 129 cellules relues,
  tous les contrôles passent.

## Non prouvé

- La ligne `sep=` : aucune page officielle trouvée. L'outil la lit, il n'en écrit jamais.
- `#GETTING_DATA` (code 43 dans un XLS) vient du code de SheetJS, pas d'une page de Microsoft.
