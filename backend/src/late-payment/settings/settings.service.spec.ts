import { SettingsService } from './settings.service';
describe('Réglages de facturation', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-01T10:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  function fixture() {
    const company = {
      findFirst: jest.fn().mockResolvedValue({
        ownerId: 'owner',
        status: 'ACTIVE',
        lateCustomBps: null,
      }),
      update: jest.fn(),
    };
    const lateRate = {
      findUnique: jest.fn().mockResolvedValue({
        semester: new Date('2026-07-01'),
        ecbBps: 240,
        legalBps: 275,
      }),
    };
    return {
      company,
      lateRate,
      service: new SettingsService({ company, lateRate } as never),
    };
  }
  it('isole la configuration et applique le plancher au point de base près', async () => {
    const { company, service } = fixture();
    expect(await service.settings('co', 'owner')).toMatchObject({
      custom: null,
      indexed: 1240,
      minimum: 825,
    });
    await expect(service.settings('co', 'owner', 824)).rejects.toThrow(
      /minimum/,
    );
    await service.settings('co', 'owner', 825);
    expect(company.update).toHaveBeenCalledTimes(1);
    expect(company.update).toHaveBeenCalledWith({
      where: { id: 'co', ownerId: 'owner', status: 'ACTIVE' },
      data: { lateCustomBps: 825 },
    });
  });
  it('refuse la modification hors droits et les taux manquants', async () => {
    const { company, lateRate, service } = fixture();
    await expect(service.settings('co', 'member', null)).rejects.toThrow();
    lateRate.findUnique.mockResolvedValue(null);
    await expect(service.settings('co', 'owner', 1500)).rejects.toThrow(
      /indisponibles/,
    );
    expect(company.update).not.toHaveBeenCalled();
  });
});
