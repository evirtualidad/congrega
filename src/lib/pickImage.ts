import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import type { ImageRef } from '../data/types';

/** Elige imágenes y las comprime en el dispositivo (ancho máx. 1280 px, JPEG 70 %). */
export async function pickCompressed(limit: number): Promise<ImageRef[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  if (res.canceled) return [];
  const out: ImageRef[] = [];
  for (const a of res.assets.slice(0, limit)) {
    const ctx = ImageManipulator.ImageManipulator.manipulate(a.uri);
    if ((a.width ?? 0) > 1280) ctx.resize({ width: 1280 });
    const rendered = await ctx.renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.7, format: ImageManipulator.SaveFormat.JPEG });
    out.push({ kind: 'uri', uri: saved.uri });
  }
  return out;
}
