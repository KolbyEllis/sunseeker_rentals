const rentalCities = require("./rentalCities");

module.exports = rentalCities.filter(
    (city) => city && Array.isArray(city.homes) && city.homes.length > 0
);
