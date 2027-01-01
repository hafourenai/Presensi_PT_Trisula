export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;

export function isValidProfilePhoto(file, bytes) {
  return file?.type === 'image/jpeg'
    && file.size > 0
    && file.size <= MAX_PROFILE_PHOTO_BYTES
    && bytes.length === file.size
    && bytes.length >= 4
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
}

export function isOwnedAvatarPath(path, userId) {
  return typeof path === 'string'
    && path.startsWith(`${userId}/`)
    && /^([0-9a-f-]{36})\/[0-9a-f-]{36}\.jpg$/i.test(path);
}
