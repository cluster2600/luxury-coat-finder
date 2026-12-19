// Search references, not certifications of quality, manufacture or authenticity.
// Keep the house, its cutters and useful label spellings together. Use a full
// name for ambiguous surnames. A cutter can have worked for several houses.
export interface Tailor {
  id: string;
  country: string;
  name: string;
  kind: 'Bespoke' | 'Historic' | 'Tailoring label' | 'Custom' | 'Trousers';
  source: string;
  aliases: string[];
  note?: string;
}

const ps = 'https://www.permanentstyle.com/';
const review = ps + '2024/10/the-tailors-i-have-known-part-1-london.html';
const row = 'https://www.savilerowbespoke.com/members/member-houses-savile-row-tailors-who-belong-to-the-bespoke-association/';
const paris = ps + '2026/11/a-brief-history-of-parisian-tailoring.html';
const germany = ps + '2024/08/the-best-german-tailors-working-today.html';
const japan = ps + '2016/10/japanese-tailors-anglofilo-sartoria-domenica-vick-tailor-and-pecora-ginza.html';
const ny = ps + '2019/01/new-york-bespoke-tailors.html';
const mexico = 'https://www.gq.com.mx/moda/articulo/traje-a-la-medida-cdmx-sastreria-tradicional';

function maker(country: string, id: string, name: string, aliases: string[] = [], source = review,
  kind: Tailor['kind'] = 'Bespoke', note?: string): Tailor {
  return { country, id, name, aliases, source, kind, note };
}

export const tailors: Tailor[] = [
  maker('IT', 'attolini', 'Cesare Attolini', ['C. Attolini', 'Sartoria Attolini', 'Attolini'], 'https://www.cesareattolini.com/pages/origins', 'Tailoring label',
    'Naples · Look for the full name. The surname alone does not distinguish Cesare from other Attolini labels.'),
  maker('IT', 'rubinacci', 'Rubinacci', ['Mariano Rubinacci', 'Luca Rubinacci', 'London House', 'ルビナッチ'], 'https://www.marianorubinacci.com/it/chi-siamo/', 'Bespoke',
    'Naples · London House was the original name. Check for Napoli or Rubinacci on the inside ticket; other shops use this name too.'),
  maker('IT', 'caraceni', 'Caraceni', [], 'https://tommyegiuliocaraceni.com/', 'Historic',
    'Family search across branches. Compare the full name and address on the pocket ticket before assigning a workshop.'),
  maker('IT', 'liverano', 'Liverano & Liverano', ['Antonio Liverano', 'Liverano', 'リヴェラーノ'], 'https://liverano.com/', 'Bespoke',
    'Florence · A dartless front is a clue. Check the maker’s ticket.'),
  maker('IT', 'caruso', 'Caruso', ['Raffaele Caruso', 'R. Caruso', 'カルーゾ'], 'https://carusomenswear.com/en/collections/abiti', 'Tailoring label',
    'Look for Raffaele Caruso on older labels. A seller may also be attributing manufacture of another brand.'),
  maker('IT', 'kiton', 'Kiton', ['Kiton Napoli', 'キートン'], 'https://kiton.com/', 'Tailoring label',
    'Check the actual label. Sellers also use Kiton in listings for Sartorio or Kired.'),
  maker('IT', 'isaia', 'Isaia', ['Gianluca Isaia', 'Isaia Napoli', 'イザイア'], 'https://www.isaia.it/', 'Tailoring label'),
  maker('IT', 'boglioli', 'Boglioli', ['Boglioli Milano', 'ボリオリ'], 'https://www.bogliolimilano.com/', 'Tailoring label'),
  maker('IT', 'piombo', 'MP Massimo Piombo', ['Massimo Piombo', 'MP Piombo', 'M.P. Massimo Piombo', 'マッシモピオンボ'], 'https://www.vogue.com/fashion-shows/designer/mp-massimo-piombo', 'Tailoring label',
    'Check for the full MP label. Piombo alone can mean lead grey in Italian.'),
  maker('IT', 'a-caraceni', 'A. Caraceni', ['Augusto Caraceni', 'Carlo Andreacchio', 'Massimiliano Andreacchio'], 'https://www.gentlemansgazette.com/a-caraceni-suit-traditions-carlo-massimiliano-andreacchio/', 'Bespoke', 'Milan'),
  maker('IT', 'd-caraceni', 'Domenico Caraceni', ['D. Caraceni'], 'https://tommyegiuliocaraceni.com/', 'Historic', 'Rome · Check era and licensing.'),
  maker('IT', 'f-caraceni', 'Ferdinando Caraceni', ['F. Caraceni', 'Nicoletta Caraceni'], ps + '2014/06/ferdinando-caraceni-central-italian-tailoring.html', 'Historic', 'Milan'),
  maker('IT', 'tg-caraceni', 'Tommy & Giulio Caraceni', ['Tommy e Giulio Caraceni', 'T&G Caraceni'], ps + '2025/02/tommy-giulio-caraceni-bespoke-tailoring-review.html', 'Bespoke', 'Rome'),
  maker('IT', 'stile-latino', 'Stile Latino', ['Vincenzo Attolini', 'V. Attolini'], 'https://www.stilelatino.com/ww/history', 'Tailoring label', 'The name Vincenzo spans generations. Check for Stile Latino on the garment.'),
  maker('IT', 'brioni', 'Brioni', ['Brioni Roma', 'ブリオーニ'], 'https://www.brioni.com/en/it/art-of-tailoring', 'Tailoring label'),
  maker('IT', 'belvest', 'Belvest', [], 'https://www.belvest.com/en/', 'Tailoring label'),
  maker('IT', 'canali', 'Canali', [], 'https://www.canali.com/', 'Tailoring label'),
  maker('IT', 'zegna', 'Ermenegildo Zegna', ['Zegna'], 'https://www.zegna.com/ch-en/', 'Tailoring label', 'Often the cloth mill. Check for a separate garment label.'),
  maker('IT', 'panico', 'Antonio Panico', ['Sartoria Panico', 'Panico Napoli']),
  maker('IT', 'ciardi', 'Sartoria Ciardi', ['Ciardi', 'Renato Ciardi', 'Enzo Ciardi', 'Roberto Ciardi'], ps + '2020/03/artisan-of-the-year-2020-sartoria-ciardi.html'),
  maker('IT', 'dalcuore', 'Sartoria Dalcuore', ['Luigi Dalcuore', 'Dalcuore']),
  maker('IT', 'pirozzi', 'Sartoria Pirozzi', ['Nunzio Pirozzi', 'Pirozzi']),
  maker('IT', 'solito', 'Sartoria Solito', ['Gennaro Solito', 'Luigi Solito', 'Solito Napoli']),
  maker('IT', 'caliendo', 'Elia Caliendo', ['Sartoria Caliendo']),
  maker('IT', 'cornacchia', 'Nicola Cornacchia', ['Sartoria Cornacchia']),
  maker('IT', 'cesare', 'Ettore de Cesare'),
  maker('IT', 'formosa', 'Sartoria Formosa', ['Formosa Napoli']),
  maker('IT', 'aloisio', 'Gaetano Aloisio', ['Sartoria Aloisio']),
  maker('IT', 'granata', 'Biagio Granata', ['Sartoria Granata']),
  maker('IT', 'musella', 'Musella Dembech', ['Gianfrancesco Musella']),
  maker('IT', 'pasinato', 'Massimo Pasinato', ['Sartoria Pasinato']),
  maker('IT', 'vergallo', 'Sartoria Vergallo', ['Vergallo']),
  maker('IT', 'vestrucci', 'Loris Vestrucci', ['Vestrucci']),
  maker('IT', 'salino', 'Vittorio Salino'),
  maker('IT', 'zizolfi', 'Ciro Zizolfi', ['Sartoria Zizolfi']),
  maker('IT', 'corcos', 'Sartoria Corcos', ['Noriyuki Miyahira'], 'https://www.sartoriacorcos.com/'),
  maker('IT', 'cerrato', 'Marco Cerrato', [], review, 'Trousers'),
  maker('IT', 'pommella', 'Pommella', ['Lino Pommella'], review, 'Trousers'),
  maker('IT', 'ambrosi', 'Salvatore Ambrosi', ['Ambrosi Napoli'], review, 'Trousers'),

  maker('GB', 'anderson-sheppard', 'Anderson & Sheppard', ['John Hitchcock']),
  maker('GB', 'sexton', 'Edward Sexton'),
  maker('GB', 'nutter', 'Tommy Nutter', ['Nutters of Savile Row'], review, 'Historic'),
  maker('GB', 'chittleborough', 'Chittleborough & Morgan', ['Roy Chittleborough', 'Joe Morgan']),
  maker('GB', 'dege', 'Dege & Skinner', ['Nick De’Ath']),
  maker('GB', 'gieves', 'Gieves & Hawkes', ['Davide Taub']),
  maker('GB', 'poole', 'Henry Poole & Co', ['Henry Poole'], row),
  maker('GB', 'huntsman', 'H. Huntsman & Sons', ['Huntsman Savile Row', 'Huntsman & Sons'], row),
  maker('GB', 'norton', 'Norton & Sons', [], row),
  maker('GB', 'richard-anderson', 'Richard Anderson', [], row),
  maker('GB', 'richard-james', 'Richard James', [], row),
  maker('GB', 'hackett', 'Hackett London', ['Hackett Savile Row'], row, 'Tailoring label'),
  maker('GB', 'chester-barrie', 'Chester Barrie', [], 'https://therake.com/default/stories/history-chester-barrie', 'Historic',
    'Crewe · Check the maker label on retailer commissions. An Austin Reed label alone does not establish Chester Barrie.'),
  maker('GB', 'benson', 'Benson & Clegg', ['Oliver Cross'], review, 'Historic'),
  maker('GB', 'graham-browne', 'Graham Browne'),
  maker('GB', 'sargent', 'Kathryn Sargent'),
  maker('GB', 'kent-haste', 'Kent & Haste', ['John Kent', 'Terry Haste']),
  maker('GB', 'manning', 'Manning & Manning'),
  maker('GB', 'michael-browne', 'Michael Browne'),
  maker('GB', 'crowe', 'P.A. Crowe', ['PA Crowe']),
  maker('GB', 'hitchcock', 'Steven Hitchcock'),
  maker('GB', 'taillour', 'Taillour'),
  maker('GB', 'sweeney', 'Thom Sweeney'),
  maker('GB', 'everest', 'Timothy Everest'),
  maker('GB', 'whitcomb', 'Whitcomb & Shaftesbury'),

  maker('FR', 'cifonelli', 'Cifonelli', ['Lorenzo Cifonelli', 'Massimo Cifonelli'], paris),
  maker('FR', 'camps', 'Camps de Luca', ['Camps de Luca Paris'], paris),
  maker('FR', 'joseph-camps', 'Joseph Camps', [], paris, 'Historic'),
  maker('FR', 'smalto', 'Francesco Smalto', ['Smalto'], paris, 'Historic'),
  maker('FR', 'arnys', 'Arnys', [], paris, 'Historic'),
  maker('FR', 'berluti', 'Berluti', [], paris, 'Tailoring label'),
  maker('FR', 'bardot', 'André Bardot', [], paris, 'Historic'),
  maker('FR', 'rousseau', 'Claude Rousseau', [], paris, 'Historic'),
  maker('ES', 'calvo', 'Calvo de Mora'),
  maker('ES', 'langa', 'Sastrería Langa'),
  maker('ES', 'reillo', 'Sastrería Reillo', ['Reillo']),
  maker('DE', 'arnulf', 'Volkmar Arnulf', [], germany),
  maker('DE', 'diehm', 'Detlev Diehm', [], germany),
  maker('DE', 'dietl', 'Max Dietl', [], germany),
  maker('DE', 'josch', 'Carlo Jösch', ['Carlo Joesch'], germany),
  maker('DE', 'schmidt', 'Schmidt & Schallmey', [], germany),
  maker('DE', 'sicking', 'Stefan Sicking', [], germany),
  maker('DE', 'schnurr', 'Markus Schnurr', [], germany),
  maker('DE', 'emmer', 'Kathrin Emmer', [], germany),
  maker('DE', 'whitfield', 'James Whitfield', [], germany),
  maker('AT', 'knize', 'Kniže', ['Knize & Co'], 'https://knize.at/'),
  maker('AT', 'netousek', 'Thomas Netousek', ['Netousek'], 'https://netousek.at/'),
  maker('SE', 'bauer', 'A.W. Bauer & Co', ['AW Bauer', 'A.W. Bauer'], 'https://www.awbauerco.com/'),
  maker('PL', 'zaremba', 'Zaremba 1894', ['Zaremba Bespoke', 'Zaremba Warszawa', 'Zaremba'], 'https://culture.pl/pl/wideo/zrobione-wlasnorecznie-pracownia-krawiecka-zaremba-wideo'),
  maker('CH', 'el-achi', 'Ziad El Achi', [], 'https://ziadelachi.ch/en/about-us/'),
  maker('TR', 'milimetric', 'Milimetric Bespoke', ['Milimetric Tailors'], 'https://www.milimetric.com/'),
  maker('LB', 'makis', 'MakisTailor', ['Makis Tailor', 'Makis’ Tailor'], 'https://makistailor.com/en'),

  maker('JP', 'suzuki', 'Kenjiro Suzuki', ['Suzuki Kenjiro'], review, 'Bespoke', 'Also look for Paris labels.'),
  maker('JP', 'ciccio', 'Sartoria Ciccio', ['Noriyuki Ueki', 'チッチオ'], ps + '2017/03/sartoria-ciccio-noriyuki-ueki-bespoke-tailor-japan.html'),
  maker('JP', 'anglofilo', 'Anglofilo', [], japan),
  maker('JP', 'domenica', 'Sartoria Domenica', [], japan),
  maker('JP', 'vick', 'Vick Tailor', [], japan),
  maker('JP', 'pecora', 'Pecora Ginza', [], japan),
  maker('KR', 'b-tailor', 'B&Tailor', ['B Tailor', 'BTailor', 'Chad Park', '비앤테일러'], ps + '2024/02/btailor-korea-real-bespoke-and-distinctive-style.html'),
  maker('KR', 'assisi', 'Assisi Bespoke', ['Assisi Tailor', 'Kim Min Soo', 'Assisi Seoul'], ps + '2023/05/assisi-bespoke-tailors-korea-fitting-a-tweed-db.html'),
  maker('KR', 'museo', 'Luca Museo'),
  maker('HK', 'chan', 'W.W. Chan & Sons', ['WW Chan', 'W.W. Chan', 'WWChan'], 'https://shop.wwchan.com/'),
  maker('HK', 'anthology', 'The Anthology', ['The Anthology HK'], review, 'Tailoring label'),
  maker('HK', 'e-italian', 'E.Italian', ['EItalian']),
  maker('HK', 'prologue', 'Prologue Hong Kong', ['Prologue HK', 'Prologue Tailor'], review, 'Custom'),
  maker('SG', 'seah', 'Kevin Seah', [], 'https://www.kevinseah.com/'),
  maker('SG', 'prestigious', 'The Prestigious Bespoke', ['Thomas Wong', 'The Prestigious Tailors'], 'https://www.theprestigiousbespoke.com/faqs'),
  maker('IN', 'vaish', 'Vaish at Rivoli', ['Vaish Tailors'], 'https://vaish.com/true-bespoke-suiting/'),
  maker('IN', 'bawker', 'Syed Bawker & Co', ['Syed Bawker'], 'https://www.mansworldindia.com/fashion/12-tailoring-houses-in-india-that-nail-the-craft', 'Custom'),
  maker('AU', 'zink', 'Zink & Sons', ['Zink and Sons'], 'https://www.zinkandsons.com.au/tailoring'),
  maker('NZ', 'crane', 'Crane Brothers', [], 'https://crane-brothers.com/made-to-measure', 'Custom'),
  maker('NG', 'okunoren', 'Okunoren', [], 'https://okunoren.com/tailoring/', 'Custom'),
  maker('NG', 'atafo', 'ATAFO', ['Mai Atafo'], 'https://atafo.africa/', 'Custom'),
  maker('ZA', 'mukendi', 'Raphaël Mukendi', ['Raphael Mukendi Bespoke'], 'https://www.raphaelmukendibespoke.co.za/', 'Bespoke'),

  maker('US', 'martorano', 'Paolo Martorano'),
  maker('US', 'logsdail', 'Leonard Logsdail', ['Len Logsdail'], ny),
  maker('US', 'genuardi', 'Joseph Genuardi', ['Genuardi'], ny),
  maker('US', 'tiefenbrun', 'Yosel Tiefenbrun', ['Tiefenbrun'], ny),
  maker('US', 'shattuck', 'Frank Shattuck', [], ny),
  maker('US', 'corvato', 'Nino Corvato', [], ny, 'Historic'),
  maker('US', 'caldarone', 'Nino Caldarone', [], ny, 'Historic'),
  maker('US', 'ercole', 'Franco Ercole', ['Ercole Bespoke'], ny),
  maker('US', 'fioravanti', 'Bill Fioravanti', [], ny, 'Historic'),
  maker('US', 'flusser', 'Alan Flusser', [], ny, 'Custom'),
  maker('US', 'hickey-freeman', 'Hickey Freeman', ['Hickey-Freeman'], 'https://archives.lib.rochester.edu/repositories/2/resources/827', 'Historic',
    'Rochester · Check the model and length on the jacket ticket. LNG and XLG are different lengths.'),
  maker('US', 'mueser', 'J. Mueser', ['Jake Mueser'], ny, 'Custom'),
  maker('CA', 'garrison', 'Garrison Bespoke', [], 'https://garrisonbespoke.com/', 'Custom'),
  maker('CA', 'francesco', 'Sr Francesco', [], review, 'Historic', 'Toronto'),
  maker('MX', 'tomorrowland', 'Tomorrowland Tailors', [], mexico, 'Custom'),
  maker('MX', 'welton', 'Welton & Sons', ['Enrique Welton'], mexico, 'Custom'),
  maker('MX', 'morera', 'Morera Grosso', [], mexico, 'Custom'),
  maker('BR', 'camargo', 'Camargo Alfaiataria', ['João Camargo'], 'https://www.camargoalfaiataria.com.br/', 'Custom'),
  maker('AR', 'de-carlo', 'Luigi De Carlo', [], 'https://luigidecarlo.com.ar/', 'Custom'),
];

// Catalogue searches also include seller prose and readable photo labels.
export const makerChoices = [
  { id: 'armani', name: 'Armani family', aliases: ['Armani', 'MANI', 'Borgonuovo 21', 'Armany', 'Armanni', 'Armnai'] },
  { id: 'mani', name: 'MANI', aliases: [] },
  ...tailors,
];

// Search the family name for all four Caraceni branches. Dedicated secondary
// terms also find listings which omit the modern house name.
export const priorityNames = ['attolini', 'rubinacci', 'caraceni', 'liverano', 'caruso', 'kiton', 'isaia', 'boglioli', 'piombo'];
