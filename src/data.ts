import type { Game } from './types'

export const sampleGames: Game[] = [
  {
    id: 'demo-1', title: 'Wingspan', publisher: 'Stonemaier Games', genre: 'Engine building',
    minPlayers: 1, maxPlayers: 5, minMinutes: 40, maxMinutes: 70, yearPublished: 2019,
    description: 'A competitive, medium-weight, card-driven bird-collection game.', imageUrl: null,
    barcode: null, location: 'Living room · Shelf A', ownedSince: '2025-03-16',
  },
  {
    id: 'demo-2', title: 'Azul', publisher: 'Plan B Games', genre: 'Abstract strategy',
    minPlayers: 2, maxPlayers: 4, minMinutes: 30, maxMinutes: 45, yearPublished: 2017,
    description: 'Draft colorful tiles and create the most beautiful royal mosaic.', imageUrl: null,
    barcode: null, location: 'Living room · Shelf A', ownedSince: '2024-11-02',
  },
  {
    id: 'demo-3', title: 'Cascadia', publisher: 'Flatout Games', genre: 'Tile placement',
    minPlayers: 1, maxPlayers: 4, minMinutes: 30, maxMinutes: 45, yearPublished: 2021,
    description: 'Build a diverse landscape and create habitats for Pacific Northwest wildlife.', imageUrl: null,
    barcode: null, location: 'Office · Shelf B', ownedSince: '2025-06-08',
  },
  {
    id: 'demo-4', title: 'The Crew: Mission Deep Sea', publisher: 'Kosmos', genre: 'Cooperative trick-taking',
    minPlayers: 2, maxPlayers: 5, minMinutes: 20, maxMinutes: 20, yearPublished: 2021,
    description: 'Work together in a silent, cooperative dive into the depths.', imageUrl: null,
    barcode: null, location: 'Living room · Shelf C', ownedSince: '2025-01-21',
  },
  {
    id: 'demo-5', title: 'Ticket to Ride: Europe', publisher: 'Days of Wonder', genre: 'Route building',
    minPlayers: 2, maxPlayers: 5, minMinutes: 30, maxMinutes: 60, yearPublished: 2005,
    description: 'Collect train cards and connect iconic cities across Europe.', imageUrl: null,
    barcode: null, location: 'Living room · Shelf B', ownedSince: '2023-08-11',
  },
  {
    id: 'demo-6', title: 'Patchwork', publisher: 'Lookout Games', genre: 'Tile placement',
    minPlayers: 2, maxPlayers: 2, minMinutes: 15, maxMinutes: 30, yearPublished: 2014,
    description: 'Compete to build the coziest quilt from a patchwork of shapes.', imageUrl: null,
    barcode: null, location: 'Office · Shelf B', ownedSince: '2024-02-13',
  },
]

export const coverStyles = ['cover-forest', 'cover-coral', 'cover-sky', 'cover-rose', 'cover-gold', 'cover-lilac']