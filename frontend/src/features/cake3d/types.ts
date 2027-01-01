export type CakeTier = {
  level: number
  diameter_cm: number
  height_cm: number
  icing_color: string
  flavor: string
}

export type CakeTopperPart = {
  shape: 'sphere' | 'cylinder' | 'cone'
  color: string
  position: [number, number, number]
  scale: [number, number, number]
}

export type CakeCharacterTopper = {
  enabled: boolean
  description: string
  parts: CakeTopperPart[]
}

export type CakeSideText = {
  tier_level: number
  text: string
}

export type CakeSpec = {
  version: string
  title: string
  tiers: CakeTier[]
  toppings: Array<{
    type: 'strawberry' | 'macaron' | 'sprinkles' | 'drip' | 'candle' | 'cherry' | 'sugar_pearls' | 'wafer'
    count: number
  }>
  topper_text: string
  side_texts: CakeSideText[]
  character_topper: CakeCharacterTopper
  allergen_notes: string[]
  budget_limit: number
}
