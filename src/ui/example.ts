import type { Language } from "../i18n/language";

// Fictional price lists. The new one is in another order and holds one repeated reference.
const files = {
  fr: {
    old: [
      "Référence;Désignation;Prix HT;Stock;Date tarif;Fournisseur",
      "VIS-001;Vis inox 4 x 40;12,50;340;15/01/2025;Atelier Nord",
      "VIS-002;Vis laiton 3 x 25;9,80;120;15/01/2025;Atelier Nord",
      "BOU-010;Boulon M8;0,45;2 500;15/01/2025;Fixations Durand",
      "ECR-020;Écrou M8;0,12;4 000;15/01/2025;Fixations Durand",
      "RON-030;Rondelle plate 8 mm;0,05;9 000;15/01/2025;Fixations Durand",
      "CHE-040;Cheville nylon 8 mm;0,09;1 200;15/01/2025;Atelier Nord",
      "CRO-050;Crochet mural;3,20;85;15/01/2025;Maison Lenoir",
    ],
    new: [
      "Référence;Désignation;Stock;Prix HT;Date tarif;Remise",
      "CRO-050;Crochet mural;85;3.20;2025-01-15;5 %",
      "ECR-020;Écrou M8;3 750;0.12;2025-01-15;",
      "VIS-001;Vis inox 4 x 40;310;13.10;2026-01-20;",
      "BOU-010;Boulon acier M8;2 500;0.45;2025-01-15;",
      "PIT-060;Piton à visser;400;0.75;2026-01-20;10 %",
      "VIS-002;Vis laiton 3 x 25;120;9.80;2025-01-15;",
      "CHE-040;Cheville nylon 8 mm;1 200;0.09;2025-01-15;",
      "CHE-040;Cheville nylon 8 mm, lot de 50;60;4.10;2026-01-20;",
    ],
    names: { old: "tarif-2025.csv", new: "tarif-2026.csv" },
  },
  en: {
    old: [
      "Reference,Description,Net price,Stock,Price date,Supplier",
      "SCR-001,Stainless screw 4 x 40,12.50,340,2025-01-15,North Workshop",
      "SCR-002,Brass screw 3 x 25,9.80,120,2025-01-15,North Workshop",
      'BOL-010,Bolt M8,0.45,"2,500",2025-01-15,Durand Fasteners',
      'NUT-020,Nut M8,0.12,"4,000",2025-01-15,Durand Fasteners',
      'WAS-030,Flat washer 8 mm,0.05,"9,000",2025-01-15,Durand Fasteners',
      'PLU-040,Nylon plug 8 mm,0.09,"1,200",2025-01-15,North Workshop',
      "HOO-050,Wall hook,3.20,85,2025-01-15,Black House",
    ],
    new: [
      "Reference,Description,Stock,Net price,Price date,Discount",
      "HOO-050,Wall hook,85,3.2,2025-01-15,5%",
      "NUT-020,Nut M8,3750,0.12,2025-01-15,",
      "SCR-001,Stainless screw 4 x 40,310,13.1,2026-01-20,",
      "BOL-010,Steel bolt M8,2500,0.45,2025-01-15,",
      "EYE-060,Screw eye,400,0.75,2026-01-20,10%",
      "SCR-002,Brass screw 3 x 25,120,9.8,2025-01-15,",
      "PLU-040,Nylon plug 8 mm,1200,0.09,2025-01-15,",
      'PLU-040,"Nylon plug 8 mm, pack of 50",60,4.1,2026-01-20,',
    ],
    names: { old: "prices-2025.csv", new: "prices-2026.csv" },
  },
};

export function exampleFiles(language: Language) {
  const { old, new: next, names } = files[language];
  const file = (lines: string[], name: string) => new File([lines.join("\r\n")], name);
  return { old: file(old, names.old), new: file(next, names.new) };
}
