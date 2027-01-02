'use strict';

/**
 * Built-in word lists. Lowercase only, no apostrophes, so every word
 * can be typed exactly as displayed (French accents included).
 * Classic script in the browser; require()-able in Node for tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CadenceWords = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ENGLISH = [
    'the', 'of', 'and', 'a', 'in', 'that', 'it', 'was', 'for', 'on',
    'are', 'as', 'with', 'they', 'at', 'this', 'have', 'from', 'or', 'one',
    'had', 'by', 'words', 'but', 'not', 'what', 'all', 'were', 'we', 'when',
    'your', 'their', 'will', 'there', 'about', 'which', 'them', 'then', 'she',
    'do', 'into', 'time', 'has', 'look', 'two', 'more', 'write', 'go', 'see',
    'number', 'no', 'way', 'could', 'people', 'my', 'than', 'first', 'water',
    'been', 'call', 'who', 'now', 'find', 'long', 'down', 'day', 'did', 'get',
    'come', 'made', 'may', 'part', 'over', 'new', 'sound', 'take', 'only',
    'little', 'work', 'know', 'place', 'year', 'live', 'me', 'back', 'give',
    'most', 'very', 'after', 'thing', 'our', 'just', 'name', 'good', 'man',
    'think', 'say', 'great', 'where', 'help', 'through', 'much', 'before',
    'line', 'right', 'too', 'mean', 'old', 'any', 'same', 'tell', 'boy',
    'follow', 'came', 'want', 'show', 'also', 'many', 'often', 'glad', 'light',
    'city', 'children', 'world', 'school', 'state', 'family', 'student',
    'young', 'until', 'form', 'food', 'keep', 'open', 'early', 'idea', 'paper',
    'group', 'house', 'point', 'country', 'power', 'hour', 'went', 'run',
    'each', 'north', 'once', 'room', 'mother', 'area', 'money', 'serve',
    'soldier', 'came', 'plant', 'door', 'feet', 'land', 'stood', 'system',
    'early', 'power', 'hour', 'game', 'often', 'house', 'watch', 'color',
    'face', 'wood', 'ever', 'back', 'girl', 'minute', 'strong', 'listen',
    'nation', 'boat', 'rain', 'fish', 'mountain', 'north', 'once', 'base',
    'hear', 'motor', 'set', 'order', 'eye', 'lot', 'together', 'foot',
    'sea', 'land', 'side', 'door', 'fish', 'away', 'animal', 'house', 'point',
    'page', 'letter', 'mother', 'answer', 'found', 'study', 'still', 'learn',
    'should', 'world', 'high', 'ever', 'paper', 'often', 'state', 'list',
    'mother', 'night', 'hand', 'place', 'star', 'rock', 'heart', 'field',
    'east', 'lot', 'wood', 'fire', 'upon', 'paper', 'group', 'often', 'house',
  ];

  const FRENCH = [
    'le', 'la', 'les', 'de', 'des', 'un', 'une', 'et', 'est', 'dans',
    'que', 'qui', 'au', 'du', 'il', 'à', 'ce', 'de', 'pour', 'sur',
    'se', 'pas', 'avec', 'mais', 'ou', 'être', 'avoir', 'faire', 'comme',
    'tout', 'toutes', 'tous', 'leur', 'leurs', 'nous', 'vous', 'ils', 'elle',
    'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'notre',
    'votre', 'ceci', 'cela', 'ici', 'là', 'alors', 'aussi', 'très', 'bien',
    'beaucoup', 'peu', 'jamais', 'toujours', 'souvent', 'parfois', 'déjà',
    'encore', 'puis', 'donc', 'car', 'parce', 'quand', 'pourquoi', 'comment',
    'où', 'qui', 'quoi', 'quel', 'quelle', 'quels', 'quelles', 'monde',
    'temps', 'jour', 'nuit', 'homme', 'femme', 'enfant', 'ami', 'famille',
    'maison', 'ville', 'pays', 'monde', 'soleil', 'lune', 'mer', 'rivière',
    'montagne', 'forêt', 'fleur', 'arbre', 'animal', 'oiseau', 'chien',
    'chat', 'livre', 'lettre', 'mot', 'parole', 'histoire', 'école',
    'travail', 'argent', 'main', 'corps', 'tête', 'cœur', 'visage', 'cheveux',
    'voiture', 'train', 'bateau', 'rue', 'porte', 'fenêtre', 'table', 'chaise',
    'cuisine', 'jardin', 'marché', 'marché', 'temps', 'heure', 'minute',
    'semaine', 'mois', 'année', 'matin', 'soir', 'nuit', 'été', 'hiver',
    'printemps', 'automne', 'pluie', 'neige', 'vent', 'froid', 'chaud',
    'grand', 'petit', 'beau', 'joli', 'bon', 'mauvais', 'nouveau', 'vieux',
    'premier', 'dernier', 'autre', 'même', 'chaque', 'quelque', 'aucun',
    'personne', 'gens', 'tous', 'autrui', 'chacun', 'chose', 'affaire',
    'manière', 'façon', 'raison', 'cause', 'moment', 'lieu', 'partie',
    'ensemble', 'devant', 'derrière', 'dessus', 'dessous', 'près', 'loin',
    'haut', 'bas', 'avant', 'après', 'pendant', 'depuis', 'chez', 'vers',
    'contre', 'entre', 'sans', 'sous', 'par', 'chez', 'selon', 'grâce',
    'aller', 'venir', 'voir', 'dire', 'prendre', 'donner', 'parler', 'écouter',
    'lire', 'écrire', 'manger', 'boire', 'dormir', 'marcher', 'courir',
    'jouer', 'chanter', 'danser', 'rire', 'pleurer', 'aimer', 'vouloir',
    'pouvoir', 'devoir', 'savoir', 'connaître', 'croire', 'penser', 'sembler',
    'devenir', 'rester', 'vivre', 'mourir', 'naître', 'grandir', 'apprendre',
    'enseigner', 'travailler', 'vivre', 'habiter', 'arriver', 'partir',
    'entrer', 'sortir', 'monter', 'descendre', 'ouvrir', 'fermer', 'porter',
    'mettre', 'poser', 'chercher', 'trouver', 'perdre', 'garder', 'oublier',
    'retenir', 'apprendre', 'demander', 'répondre', 'raconter', 'expliquer',
    'montrer', 'regarder', 'écouter', 'sentir', 'toucher', 'goûter', 'parler',
    'café', 'pain', 'lait', 'fromage', 'lumière', 'soleil', 'pluie', 'neige',
    'garçon', 'fille', 'jeune', 'vieux', 'beau', 'joli', 'grand', 'petit',
  ];

  // De-duplicate while preserving order (lists above are curated, not strict).
  function unique(list) {
    return [...new Set(list)];
  }

  return {
    en: unique(ENGLISH),
    fr: unique(FRENCH),
    all: { en: unique(ENGLISH), fr: unique(FRENCH) },
  };
});
