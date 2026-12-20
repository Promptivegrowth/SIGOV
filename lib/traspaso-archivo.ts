/**
 * Un archivo elegido en una pantalla y leído en la siguiente (W2: «Nuevo PCI»
 * elige el Excel y el importador lo lee). Vive solo en la memoria de la
 * pestaña: si se recarga la página, el importador pide el archivo de nuevo.
 */
let pendiente: File | null = null

export function dejarArchivo(archivo: File) {
  pendiente = archivo
}

/** El archivo dejado, una sola vez. */
export function tomarArchivo(): File | null {
  const a = pendiente
  pendiente = null
  return a
}
