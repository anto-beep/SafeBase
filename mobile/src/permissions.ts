// Camera and photo-library access, asked only when the worker taps Add photo,
// with a short reason first and an Open Settings path if it was turned off.
import { Alert, Linking } from "react-native";
import * as ImagePicker from "expo-image-picker";

type Kind = "camera" | "library";

const COPY: Record<Kind, { title: string; why: string }> = {
  camera: { title: "Use your camera?", why: "SafeBase uses the camera only to photograph the hazard or incident so the record shows exactly what happened." },
  library: { title: "Choose from your photos?", why: "SafeBase opens your photos only so you can attach pictures of the hazard or incident to this report." },
};

const ask = (title: string, message: string, okLabel: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(title, message, [
      { text: "Not now", style: "cancel", onPress: () => resolve(false) },
      { text: okLabel, onPress: () => resolve(true) },
    ]),
  );

export async function ensurePhotoPermission(kind: Kind): Promise<boolean> {
  const get = kind === "camera" ? ImagePicker.getCameraPermissionsAsync : ImagePicker.getMediaLibraryPermissionsAsync;
  const request = kind === "camera" ? ImagePicker.requestCameraPermissionsAsync : ImagePicker.requestMediaLibraryPermissionsAsync;
  const current = await get();
  if (current.granted) return true;
  if (!current.canAskAgain) {
    const open = await ask("Access is turned off", `${COPY[kind].why} Turn it on in Settings to add photos.`, "Open Settings");
    if (open) Linking.openSettings();
    return false;
  }
  if (!(await ask(COPY[kind].title, COPY[kind].why, "Continue"))) return false;
  const res = await request();
  if (res.granted) return true;
  if (!res.canAskAgain) {
    const open = await ask("Access is turned off", "You can still log the report without photos, or turn access on in Settings.", "Open Settings");
    if (open) Linking.openSettings();
  }
  return false;
}
