/**
 * Partage le PDF par la feuille de partage du système (iPhone : Fichiers, Mail, WhatsApp, Imprimer…) quand le
 * navigateur sait partager des fichiers ; sinon le télécharge. Annuler le partage n'est pas une erreur.
 * L'app n'envoie rien elle-même : le partage passe par l'appareil de l'utilisateur.
 */
export async function sharePdf(blob: Blob, filename: string, title: string): Promise<void> {
  const file = new File([blob], filename, { type: 'application/pdf' })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      throw e
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
