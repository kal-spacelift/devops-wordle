const {
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
} = require('obscenity');

const CUSTOM_BAD_WORDS = [
  'fuck','fuk','fuc','fck','fucc','fking','fukin',
  'shit','sht','shyt',
  'bitch','btch','biatch','bich',
  'cunt','cnt','kunt',
  'asshole','ahole','azzhole','azz',
  'bastard','bstrd',
  'dick','dik','dck',
  'pussy','pusy','pussi',
  'cock','kok',
  'whore','hore',
  'slut','slutt',
  'rape','rapist',
  'nigger','nigga','niga','niger',
  'faggot','fagot','fag',
  'retard','retart',
  'spic','kike','chink','dyke','tranny',
  'nazi','hitler','jihad','isis',
];

const englishMatcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

function normalize(s) {
  return String(s)
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a')
    .replace(/[^a-z]/g, '');
}

function isProfane(raw) {
  if (raw == null) return false;
  if (englishMatcher.hasMatch(String(raw))) return true;
  const norm = normalize(raw);
  if (!norm) return false;
  for (const bad of CUSTOM_BAD_WORDS) {
    if (norm.includes(bad)) return true;
  }
  return false;
}

module.exports = { isProfane, normalize, CUSTOM_BAD_WORDS };
