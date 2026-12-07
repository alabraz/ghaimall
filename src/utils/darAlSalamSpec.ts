export type CategoryCode = 'A' | 'B' | 'C' | 'D' | 'E';

export interface BuildingSpec {
  categoryCode: CategoryCode;
  buildingCode: string;
  totalFloors: number;
  apartmentsPerFloor: number;
  totalApartments: number;
}

export interface CategorySpec {
  categoryCode: CategoryCode;
  nameAr: string;
  apartmentsPerFloor: number;
  expectedBuildingsCount: number;
  expectedApartmentsCount: number;
}

export const DAR_AL_SALAM_CATEGORIES: CategorySpec[] = [
  {
    categoryCode: 'A',
    nameAr: 'الفئة A (6 شقق/طابق)',
    apartmentsPerFloor: 6,
    expectedBuildingsCount: 6,
    expectedApartmentsCount: 648,
  },
  {
    categoryCode: 'B',
    nameAr: 'الفئة B (4 شقق/طابق)',
    apartmentsPerFloor: 4,
    expectedBuildingsCount: 4,
    expectedApartmentsCount: 304,
  },
  {
    categoryCode: 'C',
    nameAr: 'الفئة C (4 شقق/طابق)',
    apartmentsPerFloor: 4,
    expectedBuildingsCount: 4,
    expectedApartmentsCount: 288,
  },
  {
    categoryCode: 'D',
    nameAr: 'الفئة D (4 شقق/طابق)',
    apartmentsPerFloor: 4,
    expectedBuildingsCount: 14,
    expectedApartmentsCount: 1120,
  },
  {
    categoryCode: 'E',
    nameAr: 'الفئة E (4 شقق/طابق)',
    apartmentsPerFloor: 4,
    expectedBuildingsCount: 8,
    expectedApartmentsCount: 864,
  },
];

export const DAR_AL_SALAM_BUILDINGS: BuildingSpec[] = [
  // Category A (6 buildings, 648 apartments)
  { categoryCode: 'A', buildingCode: 'AA1', totalFloors: 16, apartmentsPerFloor: 6, totalApartments: 96 },
  { categoryCode: 'A', buildingCode: 'AA2', totalFloors: 16, apartmentsPerFloor: 6, totalApartments: 96 },
  { categoryCode: 'A', buildingCode: 'AB1', totalFloors: 18, apartmentsPerFloor: 6, totalApartments: 108 },
  { categoryCode: 'A', buildingCode: 'AB2', totalFloors: 18, apartmentsPerFloor: 6, totalApartments: 108 },
  { categoryCode: 'A', buildingCode: 'AC1', totalFloors: 20, apartmentsPerFloor: 6, totalApartments: 120 },
  { categoryCode: 'A', buildingCode: 'AC2', totalFloors: 20, apartmentsPerFloor: 6, totalApartments: 120 },

  // Category B (4 buildings, 304 apartments)
  { categoryCode: 'B', buildingCode: 'BA1', totalFloors: 18, apartmentsPerFloor: 4, totalApartments: 72 },
  { categoryCode: 'B', buildingCode: 'BA2', totalFloors: 18, apartmentsPerFloor: 4, totalApartments: 72 },
  { categoryCode: 'B', buildingCode: 'BB1', totalFloors: 20, apartmentsPerFloor: 4, totalApartments: 80 },
  { categoryCode: 'B', buildingCode: 'BB2', totalFloors: 20, apartmentsPerFloor: 4, totalApartments: 80 },

  // Category C (4 buildings, 288 apartments)
  { categoryCode: 'C', buildingCode: 'CA1', totalFloors: 16, apartmentsPerFloor: 4, totalApartments: 64 },
  { categoryCode: 'C', buildingCode: 'CA2', totalFloors: 16, apartmentsPerFloor: 4, totalApartments: 64 },
  { categoryCode: 'C', buildingCode: 'CB1', totalFloors: 20, apartmentsPerFloor: 4, totalApartments: 80 },
  { categoryCode: 'C', buildingCode: 'CB2', totalFloors: 20, apartmentsPerFloor: 4, totalApartments: 80 },

  // Category D (14 buildings, 1,120 apartments)
  ...Array.from({ length: 14 }, (_, idx): BuildingSpec => ({
    categoryCode: 'D',
    buildingCode: `D${idx + 1}`,
    totalFloors: 20,
    apartmentsPerFloor: 4,
    totalApartments: 80,
  })),

  // Category E (8 buildings, 864 apartments)
  ...['EC', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'].map(
    (buildingCode): BuildingSpec => ({
      categoryCode: 'E',
      buildingCode,
      totalFloors: 27,
      apartmentsPerFloor: 4,
      totalApartments: 108,
    }),
  ),
];

export function formatApartmentNumber(floorNumber: number, unitSequence: number): string {
  if (!Number.isInteger(floorNumber) || floorNumber < 1) {
    throw new Error(`Invalid floorNumber: ${floorNumber}. Floor 0 is not allowed.`);
  }
  if (!Number.isInteger(unitSequence) || unitSequence < 1 || unitSequence > 99) {
    throw new Error(`Invalid unitSequence: ${unitSequence}. Must be between 1 and 99.`);
  }
  return `${floorNumber}${String(unitSequence).padStart(2, '0')}`;
}

export function generateApartmentsForBuilding(spec: BuildingSpec) {
  const generated: Array<{
    buildingCode: string;
    floorNumber: number;
    unitSequence: number;
    apartmentNumber: string;
  }> = [];

  for (let floor = 1; floor <= spec.totalFloors; floor += 1) {
    for (let unit = 1; unit <= spec.apartmentsPerFloor; unit += 1) {
      generated.push({
        buildingCode: spec.buildingCode,
        floorNumber: floor,
        unitSequence: unit,
        apartmentNumber: formatApartmentNumber(floor, unit),
      });
    }
  }

  return generated;
}
