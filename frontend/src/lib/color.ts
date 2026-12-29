export function contrastTextColor(hexColor: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hexColor)
  if (!match) return '#1c1917'

  const linearize = (offset: number) => {
    const channel = Number.parseInt(match[1].slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * linearize(0) + 0.7152 * linearize(2) + 0.0722 * linearize(4)

  return luminance > 0.179 ? '#1c1917' : '#ffffff'
}
