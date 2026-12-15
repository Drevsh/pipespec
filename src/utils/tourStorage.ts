const TOUR_STORAGE_KEY = 'pipespec_editor_tour_v1';

export function readTourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_STORAGE_KEY) === 'seen';
  } catch (error) {
    console.warn('Could not read editor tour status:', error);
    return false;
  }
}

export function saveTourSeen(): void {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, 'seen');
  } catch (error) {
    console.warn('Could not save editor tour status:', error);
  }
}
