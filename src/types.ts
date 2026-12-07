export type Game = {
  id: string
  title: string
  publisher: string
  genre: string
  minPlayers: number
  maxPlayers: number
  minMinutes: number
  maxMinutes: number
  yearPublished: number | null
  description: string
  imageUrl: string | null
  barcode: string | null
  location: string
  ownedSince: string
}

export type GameDraft = Omit<Game, 'id' | 'ownedSince' | 'location'> & {
  location?: string
}

export type UserProfile = {
  username: string
  role: 'user' | 'admin'
  must_change_password: boolean
}