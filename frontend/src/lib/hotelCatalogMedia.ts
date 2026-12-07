import cuscoHotelLobbyImg from '../assets/images/cusco_hotel_card_1796238084694.jpg';
import cuscoRoomBathroomImg from '../assets/images/cusco_room_bathroom_1796613337866.jpg';
import cuscoRoomDoubleImg from '../assets/images/cusco_room_double_1796613338890.jpg';
import cuscoRoomMatrimonialImg from '../assets/images/cusco_room_matrimonial_1796613337344.jpg';
import cuscoRoomStandardImg from '../assets/images/cusco_room_standard_1796613338017.jpg';
import cuscoRoomSuiteImg from '../assets/images/cusco_room_suite_1796613337387.jpg';
import type { RoomItem, RoomPhotoItem } from '../types.ts';

export const HOTEL_CATALOG_PHOTOS = {
  double: cuscoRoomDoubleImg,
  matrimonial: cuscoRoomMatrimonialImg,
  suite: cuscoRoomSuiteImg,
  standard: cuscoRoomStandardImg,
  bathroom: cuscoRoomBathroomImg,
  lobby: cuscoHotelLobbyImg,
  cuscoView: './assets/travel/cusco_sanblas.jpg',
  sacredValleyView: './assets/travel/valle_sagrado.jpg',
};

export function resolveHotelRoomPhotos(room: RoomItem, businessZone?: string): RoomPhotoItem[] {
  if (room.photos && room.photos.length > 0) {
    return room.photos;
  }
  const zoneLow = (businessZone || '').toLowerCase();
  const isValley = zoneLow.includes('urubamba') || zoneLow.includes('valle sagrado');
  const viewPhoto = isValley ? HOTEL_CATALOG_PHOTOS.sacredValleyView : HOTEL_CATALOG_PHOTOS.cuscoView;
  const viewCaption = isValley
    ? 'Vista panorámica al Valle Sagrado y montañas'
    : 'Vista al Centro Histórico de Cusco';

  switch (room.roomType) {
    case 'Doble':
      return [
        { url: cuscoRoomDoubleImg, caption: 'Dormitorio Doble · 2 camas confort andino' },
        { url: cuscoRoomBathroomImg, caption: 'Baño privado con ducha tipo lluvia y mármol' },
        { url: viewPhoto, caption: viewCaption },
        { url: cuscoHotelLobbyImg, caption: 'Áreas comunes y patio colonial' },
      ];
    case 'Matrimonial':
      return [
        { url: cuscoRoomMatrimonialImg, caption: 'Habitación Matrimonial King con balcón' },
        { url: cuscoRoomBathroomImg, caption: 'Baño privado climatizado con amenidades' },
        { url: viewPhoto, caption: viewCaption },
      ];
    case 'Suite':
      return [
        { url: cuscoRoomSuiteImg, caption: 'Suite Panorámica Luxury Andina' },
        { url: cuscoRoomBathroomImg, caption: 'Baño de mármol con tina y ducha efecto lluvia' },
        { url: viewPhoto, caption: viewCaption },
        { url: cuscoHotelLobbyImg, caption: 'Lounge privado y recepción 24h' },
      ];
    case 'Estándar':
    default:
      return [
        { url: cuscoRoomStandardImg, caption: 'Habitación Estándar con muro inca original' },
        { url: cuscoRoomBathroomImg, caption: 'Baño privado con agua caliente 24h' },
        { url: cuscoHotelLobbyImg, caption: 'Recepción y patio interior' },
      ];
  }
}
