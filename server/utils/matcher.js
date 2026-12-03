// Haversine formula to calculate distance between two coordinates in kilometers
function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c; // Distance in km
  return d;
}

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

// Function to find the nearest driver from a list of available drivers
function findNearestDriver(riderLocation, driversList) {
  if (!driversList || driversList.length === 0) return null;

  let nearestDriver = null;
  let minDistance = Infinity;

  driversList.forEach((driver) => {
    const distance = getDistanceFromLatLonInKm(
      riderLocation.lat,
      riderLocation.lng,
      driver.location.lat,
      driver.location.lng
    );

    if (distance < minDistance) {
      minDistance = distance;
      nearestDriver = { ...driver, distance: distance.toFixed(2) };
    }
  });

  return nearestDriver;
}

module.exports = findNearestDriver;