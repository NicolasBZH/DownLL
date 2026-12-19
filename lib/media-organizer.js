'use strict';

const path = require('path');

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.m4v', '.avi', '.ts', '.flv']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac']);
const PHOTO_EXTS = new Set([
  '.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif', '.avif', '.bmp', '.tif', '.tiff', '.heic', '.heif', '.svg', '.ico',
]);

const MIME_BY_EXT = Object.freeze({
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.ts': 'video/mp2t',
  '.flv': 'video/x-flv',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
});

function detectMediaType(fileName) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (PHOTO_EXTS.has(ext)) return 'photo';
  return null;
}

function mimeForExt(extOrFile) {
  const raw = String(extOrFile || '').toLowerCase();
  const ext = raw.startsWith('.') ? raw : path.extname(raw);
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function detectSourceSite(url) {
  const s = String(url || '').trim();
  if (!s) return 'local';
  try {
    const parsed = new URL(s);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (!host) return 'local';
    if (host.includes('youtube.') || host === 'youtu.be' || host === 'music.youtube.com') return 'YouTube';
    if (host.includes('tiktok.')) return 'TikTok';
    if (host.includes('instagram.')) return 'Instagram';
    if (host === 'x.com' || host.includes('twitter.')) return 'X / Twitter';
    if (host.includes('twitch.')) return 'Twitch';
    if (host.includes('vimeo.')) return 'Vimeo';
    if (host.includes('dailymotion.')) return 'Dailymotion';
    if (host.includes('soundcloud.')) return 'SoundCloud';
    if (host.includes('spotify.')) return 'Spotify';
    if (host.includes('facebook.') || host === 'fb.watch') return 'Facebook';
    if (host.includes('reddit.') || host === 'v.redd.it') return 'Reddit';
    if (host.includes('bandcamp.')) return 'Bandcamp';
    if (host.includes('deezer.')) return 'Deezer';
    if (host.includes('bilibili.')) return 'Bilibili';
    if (host.includes('rumble.')) return 'Rumble';
    if (host.includes('odysee.')) return 'Odysee';
    return host;
  } catch {
    return 'local';
  }
}

function monthKey(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return 'Inconnu';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function matchesAny(text, patterns) {
  return patterns.some((re) => re.test(text));
}

const VIDEO_CATEGORY_RULES = [
  {
    category: 'Musique',
    patterns: [
      /\b(official\s*(music\s*)?video|clip\s*officiel|lyric(s|\s*video)?|music\s*video|ft\.?|feat\.?|album|concert|live\s*session|acoustic|acoustique|remix|audio\s*officiel|cover|instrumental|karaok[eé]|mv)\b/i,
    ],
  },
  {
    category: 'Gaming',
    patterns: [
      /\b(gameplay|walkthrough|playthrough|let'?s\s*play|speedrun|minecraft|fortnite|valorant|cs2|csgo|gta|elden\s*ring|zelda|pokemon|pok[eé]mon|roblox|fifa|warzone|league\s*of\s*legends|lol|steam|ps5|xbox|nintendo|switch|gaming|twitch|esport|boss\s*fight|no\s*hit|dlc|stream)\b/i,
    ],
  },
  {
    category: 'Tutoriels',
    patterns: [
      /\b(tutori(el|al)|tuto|how\s*to|comment\s+(faire|cr[eé]er|installer|r[eé]parer)|guide|cours|formation|apprendre|learn|step\s*by\s*step|[eé]tape\s*par\s*[eé]tape|astuce|tips|tricks|recette|recipe|diy)\b/i,
    ],
  },
  {
    category: 'Tech',
    patterns: [
      /\b(unboxing|review|test\s+(du|de\s+la|complet)|benchmark|iphone|android|samsung|apple|macbook|pc\s*build|gpu|rtx|cpu|linux|windows|docker|node\.?js|javascript|python|programming|coding|code|dev|hardware|tech|ai|ia|chatgpt|gemini|llm|cyber|homelab|nas)\b/i,
    ],
  },
  {
    category: 'Sport',
    patterns: [
      /\b(football|soccer|basket|nba|tennis|f1|formula\s*1|formule\s*1|mma|ufc|boxe|boxing|workout|fitness|musculation|gym|running|course|marathon|cycling|v[eé]lo|highlights|goals?|buts?|match|entr[aîi]nement|yoga|crossfit|rugby|natation)\b/i,
    ],
  },
  {
    category: 'Films & Séries',
    patterns: [
      /\b(trailer|bande[- ]annonce|teaser|film|movie|cinema|cin[eé]ma|s[eé]rie|episode|[eé]pisode|saison|season|anime|documenta(ire|ry)|reportage|court[- ]m[eé]trage|short\s*film|vf|vostfr|1080p|2160p|4k\s*hdr|bluray)\b/i,
    ],
  },
  {
    category: 'Humour',
    patterns: [
      /\b(humour|funny|comedy|com[eé]die|sketch|stand[- ]?up|meme|m[eè]me|fail|fails|prank|parodie|parody|blague|dr[oô]le|compilation\s*(dr[oô]le|fails?)|wtf|lol|ptdr)\b/i,
    ],
  },
];

const AUDIO_TAG_RULES = [
  { tag: 'Remix', re: /\bremix\b/i },
  { tag: 'Live', re: /\b(live|concert|unplugged)\b/i },
  { tag: 'Instrumental', re: /\b(instrumental|karaok[eé]|beat)\b/i },
  { tag: 'Lo-Fi', re: /\b(lo[- ]?fi|chill|study\s*beats)\b/i },
  { tag: 'Acoustique', re: /\b(acoustic|acoustique)\b/i },
  { tag: 'Cover', re: /\bcover\b/i },
];

function autoClassify({ title = '', mediaType = 'video', duration = 0, sourceSite = '', fileName = '' } = {}) {
  const type = ['video', 'audio', 'photo'].includes(mediaType) ? mediaType : 'video';
  const dur = Number(duration) || 0;
  const hay = `${title} ${fileName} ${sourceSite}`.replace(/[_.\-]+/g, ' ').trim();
  const suggestedTags = [];

  if (type === 'photo') {
    if (/\b(screenshot|capture|screen\s*shot|snag)\b/i.test(hay)) {
      suggestedTags.push('Capture');
    }
    if (/\b(meme|m[eè]me)\b/i.test(hay)) {
      suggestedTags.push('Humour');
    }
    if (/\b(wallpaper|fond\s*d'?[eé]cran)\b/i.test(hay)) {
      suggestedTags.push('Wallpaper');
    }
    return { category: 'Photos', suggestedTags };
  }

  if (type === 'audio') {
    for (const rule of AUDIO_TAG_RULES) {
      if (rule.re.test(hay)) suggestedTags.push(rule.tag);
    }
    const isPodcast = dur >= 900 || /\b(podcast|emission|[eé]mission|interview|talk|episode|[eé]pisode|conf[eé]rence|audiobook|livre\s*audio)\b/i.test(hay);
    return {
      category: isPodcast ? 'Podcast' : 'Musique',
      suggestedTags,
    };
  }

  // Video
  if (dur > 0 && dur <= 65) {
    return { category: 'Shorts', suggestedTags: ['Short'] };
  }
  if (/tiktok/i.test(sourceSite)) {
    suggestedTags.push('TikTok');
  }
  for (const rule of VIDEO_CATEGORY_RULES) {
    if (matchesAny(hay, rule.patterns)) {
      return { category: rule.category, suggestedTags };
    }
  }
  if (dur >= 1200) {
    return { category: 'Longues', suggestedTags };
  }
  return { category: 'Vidéos', suggestedTags };
}

module.exports = {
  VIDEO_EXTS,
  AUDIO_EXTS,
  PHOTO_EXTS,
  detectMediaType,
  mimeForExt,
  detectSourceSite,
  monthKey,
  autoClassify,
};
