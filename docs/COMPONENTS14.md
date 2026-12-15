# What carries the carton?

Parcel Shift models a proposed level line based on the [Interroll RM 8310](https://www.interroll.com/fileadmin/products/product_data/RM-8310/RM8310_EN.pdf) (January 2025, pp. 22–24). Its dimensions and drive limits can be checked against published data. No physical line has been measured.

## Parts and dimensions

| Part | Proposed installation | Basis |
|---|---|---|
| Frame | Two 2,400 mm modules in line, each containing two 1,200 mm zones | RM 8310 lists a 4,320 mm maximum **per module**. The joint maintains the roller pitch. |
| Guides | 620 mm between frames, 700 mm overall frame width, 600 mm clear lane | A flexible guide on each side sits 10 mm inboard. |
| Rollers | Four EC5000 motor rollers and 36 Series 3500 followers, 50 mm diameter, 1.5 mm steel wall | Ten positions at 120 mm pitch per zone. Position five is powered. The catalogue allows up to 18 positions per zone. |
| Transmission | Nine neighbouring roller pairs per zone, 36 belts total | The [EC5000 manual, p. 58](https://www.interroll.com/fileadmin/Downloads/User_Manuals/RollerDrive/User_Manual_EC5000_UL.pdf#page=58) lists two-rib PolyVee S-1111224, designation 376, for 120 mm centres. Each zone has its own transmission. |
| Detection | One photoelectric sensor per zone | The sensor count follows the module sheet. Its position, response delay, stop logic and obstruction are scenario choices. |

## Drive force and speed

The [EC5000 manual, p. 32](https://www.interroll.com/fileadmin/Downloads/User_Manuals/RollerDrive/User_Manual_EC5000_UL.pdf#page=32) gives these figures at 20 °C for 50 W drives. The example uses 24 V DC. Tangential force at the tube equals rated output torque divided by 0.025 m. The gearbox ratio is already included in the torque.

| Gearbox | Drive speed range | Rated torque | Ideal force at tube | Acceleration torque, for reference |
|---|---:|---:|---:|---:|
| 18:1 | 0.04–1.00 m/s | 1.27 N·m | 50.8 N | 3.17 N·m |
| 21:1 | 0.04–0.86 m/s | 1.48 N·m | 59.2 N | 3.70 N·m |
| 30:1 | 0.03–0.60 m/s | 2.13 N·m | 85.2 N | 5.34 N·m |

Use the lower of the gearbox and conveyor speed ceilings. The [module specification](https://www.interroll.com/products/mcp/rm-8310) gives 0.1–1.0 m/s and up to 50 kg per zone in this range. Its faster option requires a different electrical configuration. Maximum values may be incompatible. The manual reports torque variation up to ±20% before run-in and ±10% for 95% of units after run-in.

## Three checks before trusting a run

1. **Support and clearance.** The [MCP catalogue, pp. 116–118](https://www.interroll.com/fileadmin/Downloads/Catalogs/Conveyors_MCP/Interroll_Foerdermodule_MCP-Katalog_EN.pdf#page=117) gives five supporting rollers for general sizing and three in its transition guidance. The stricter rule gives a 600 mm minimum stable base at this pitch. Straight travel needs 20 mm total side clearance, leaving 580 mm for carton width. Soft bags, sagging bottoms and high centres of gravity need separate testing.
2. **Vertical load.** The [Series 3500 table, p. 86](https://www.interroll.com/fileadmin/Downloads/Catalogs/Rollers/Conveyor_Roller_Catalog_EN.pdf#page=86) lists 350 N static per steel roller with a loose 11 mm hex shaft and PolyVee head. The [EC5000 table, p. 17](https://www.interroll.com/fileadmin/Downloads/Catalogs/RollerDrive_and_Controls/DC_Platform_EN.pdf#page=17) also lists 350 N with this head. A 50 kg carton shared evenly over five rollers places about 98 N on each. A bent base can concentrate that load. Adding roller ratings does not increase the module limit.
3. **Motion under load.** [DC Platform, pp. 113–114](https://www.interroll.com/fileadmin/Downloads/Catalogs/RollerDrive_and_Controls/DC_Platform_EN.pdf#page=113) estimates steady resistance as mass × gravity × coefficient. Its table gives 0.06 for cardboard on steel and the text discusses roughly 0.08. At 50 kg that spans 29.4–39.2 N, before acceleration. Grip during braking requires a separate measurement. The guide also calls for a drive and two followers under the product. A carton spanning two zones can rest entirely on belt-driven followers. Check that transfer under load.

For field validation, record loaded speed, start current, sensor-to-stop distance and temperature over repeated cycles. Compare held-out runs at light and heavy loads, especially through the module joint. These references establish planning inputs only. They do not certify the frame, controls, stopping system or sustained throughput.
