import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAR_AL_SALAM_BUILDINGS,
  DAR_AL_SALAM_CATEGORIES,
  formatApartmentNumber,
  generateApartmentsForBuilding,
} from '../src/utils/darAlSalamSpec.ts';

test('Dar Al-Salam has exact 5 categories, 36 buildings, and 3,224 apartments', () => {
  assert.equal(DAR_AL_SALAM_CATEGORIES.length, 5);
  assert.equal(DAR_AL_SALAM_BUILDINGS.length, 36);

  const totalUnits = DAR_AL_SALAM_BUILDINGS.reduce((sum, b) => sum + b.totalApartments, 0);
  assert.equal(totalUnits, 3224);

  for (const cat of DAR_AL_SALAM_CATEGORIES) {
    const bldgs = DAR_AL_SALAM_BUILDINGS.filter((b) => b.categoryCode === cat.categoryCode);
    assert.equal(bldgs.length, cat.expectedBuildingsCount, `Category ${cat.categoryCode} building count`);
    const units = bldgs.reduce((s, b) => s + b.totalApartments, 0);
    assert.equal(units, cat.expectedApartmentsCount, `Category ${cat.categoryCode} apartment count`);
  }
});

test('Apartment numbering excludes floor 0, formats Floor + 2-digit unit, and has zero duplicates per building', () => {
  assert.throws(() => formatApartmentNumber(0, 1));
  assert.throws(() => formatApartmentNumber(1, 0));
  assert.equal(formatApartmentNumber(1, 1), '101');
  assert.equal(formatApartmentNumber(16, 6), '1606');
  assert.equal(formatApartmentNumber(27, 4), '2704');

  let grandTotal = 0;
  for (const b of DAR_AL_SALAM_BUILDINGS) {
    const units = generateApartmentsForBuilding(b);
    assert.equal(units.length, b.totalApartments);
    assert.equal(units.some((u) => u.floorNumber === 0), false);
    const uniqueNumbers = new Set(units.map((u) => u.apartmentNumber));
    assert.equal(uniqueNumbers.size, units.length, `Duplicate apartment numbers in ${b.buildingCode}`);
    grandTotal += units.length;
  }
  assert.equal(grandTotal, 3224);
});
