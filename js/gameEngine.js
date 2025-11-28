
import { LaneType } from "./types";

export const TILE_SIZE = 40;
export const CANVAS_WIDTH = 600;
export const CANVAS_HEIGHT = 800;
const RENDER_OFFSET_X = CANVAS_WIDTH / 2;
const RENDER_OFFSET_Y = CANVAS_HEIGHT / 2 + 100;

// Helper to adjust color brightness
const adjustColor = (hex, amount) => {
    if (!hex) return '#000000';
    let usePound = false;
    if (hex[0] == "#") {
        hex = hex.slice(1);
        usePound = true;
    }
    let num = parseInt(hex, 16);
    let r = (num >> 16) + Math.round(255 * amount);
    let g = ((num >> 8) & 0x00FF) + Math.round(255 * amount);
    let b = (num & 0x0000FF) + Math.round(255 * amount);
    if (r > 255) r = 255; else if (r < 0) r = 0;
    if (g > 255) g = 255; else if (g < 0) g = 0;
    if (b > 255) b = 255; else if (b < 0) b = 0;
    return (usePound ? "#" : "") + (g | (b << 8) | (r << 16)).toString(16).padStart(6, '0');
}

export class GameEngine {
    constructor(theme) {
        this.lanes = [];
        this.player = null;
        this.score = 0;
        this.highScore = 0;
        this.cameraY = 0;
        this.isGameOver = false;
        this.deathCause = null;
        this.theme = theme;

        this.lastTime = 0;
        this.moveQueue = [];
        this.isProcessingMove = false;
        this.time = 0; // Global time for animations

        // Zone Management
        this.currentZone = 'terminal';

        this.init();
    }

    init() {
        this.lanes = [];
        this.score = 0;
        this.cameraY = 0;
        this.isGameOver = false;
        this.deathCause = null;
        this.currentZone = 'terminal';

        this.player = {
            x: 0,
            y: 0,
            renderX: 0,
            renderY: 0,
            isMoving: false,
            isDead: false,
            direction: 'up',
            stunnedUntil: 0
        };
        this.moveQueue = [];

        // Start Area
        for (let i = -5; i < 10; i++) {
            this.addLane(i, i < 3); // Force safe for first few
        }
    }

    setTheme(newTheme) {
        this.theme = newTheme;
    }

    addLane(yIndex, forceSafe = false) {
        // Basic difficulty scaling
        const difficulty = Math.min(this.score / 100, 1.0);
        const direction = Math.random() > 0.5 ? 1 : -1;
        let type = LaneType.GRASS;
        let entities = [];
        let decorations = [];
        let speed = 2.0 + (difficulty * 5.0) + (Math.random() * 2.0);

        // Simple biome logic based on score to vary visuals
        // 0-20: Terminal, 20-50: Baggage, 50+: Tarmac
        let effectiveZone = 'terminal';
        if (yIndex > 20) effectiveZone = 'baggage';
        if (yIndex > 50) effectiveZone = 'runway';

        // Cycle zones occasionally after 50
        if (yIndex > 80) {
            const cycle = Math.floor(yIndex / 30) % 3;
            effectiveZone = cycle === 0 ? 'terminal' : cycle === 1 ? 'baggage' : 'runway';
        }

        if (forceSafe) {
            type = LaneType.GRASS;
            const numDecor = Math.floor(Math.random() * 2);
            for (let i = 0; i < numDecor; i++) {
                decorations.push({
                    x: Math.floor(Math.random() * 12) - 6,
                    type: Math.random() > 0.5 ? 'plant' : 'bench',
                    color: '#27ae60'
                });
            }
        } else {
            const rnd = Math.random();

            if (effectiveZone === 'runway') {
                if (rnd < 0.7) {
                    type = LaneType.ROAD;
                    // High speed planes or service trucks
                    if (Math.random() < 0.4) {
                        entities.push({ x: direction === 1 ? -15 : 15, y: yIndex, width: 4.5, speed: speed * 2.5, type: 'plane' });
                    } else {
                        const count = Math.floor(Math.random() * 2) + 1;
                        let cx = Math.random() * -5;
                        for (let i = 0; i < count; i++) {
                            entities.push({ x: cx, y: yIndex, width: 2.2, speed: speed, type: 'car' }); // Service Truck
                            cx += 8 + Math.random() * 5;
                        }
                    }
                } else {
                    type = LaneType.GRASS;
                }
            }
            else if (effectiveZone === 'baggage') {
                if (rnd < 0.6) {
                    type = LaneType.WATER; // Conveyor
                    const numLogs = Math.floor(Math.random() * 2) + 2;
                    let currentX = -8;
                    for (let i = 0; i < numLogs; i++) {
                        const width = Math.random() * 1.5 + 2;
                        entities.push({ x: currentX, y: yIndex, width: width, speed: speed * 0.7, type: 'log' }); // Pallets
                        currentX += width + 3;
                    }
                } else {
                    type = LaneType.GRASS;
                }
            }
            else { // Terminal
                if (rnd < 0.5) {
                    type = LaneType.ROAD; // Walkway
                    const count = Math.floor(Math.random() * 3) + 1;
                    let cx = Math.random() * -5;
                    for (let i = 0; i < count; i++) {
                        entities.push({ x: cx, y: yIndex, width: 1.5, speed: speed * 0.5, type: 'car' }); // Carts/Suitcases
                        cx += 5 + Math.random() * 5;
                    }
                } else {
                    type = LaneType.GRASS;
                }
            }
        }

        // Prevent double water trap
        if (type === LaneType.WATER) {
            const last = this.lanes[this.lanes.length - 1];
            const secondLast = this.lanes[this.lanes.length - 2];
            if (last?.type === LaneType.WATER && secondLast?.type === LaneType.WATER) {
                type = LaneType.GRASS;
                entities = [];
            }
        }

        this.lanes.push({
            id: yIndex,
            y: yIndex,
            type,
            zone: effectiveZone,
            speed,
            direction,
            entities,
            decorations
        });
    }

    handleInput(key) {
        if (this.isGameOver || this.player.isDead) return;

        let dir = null;
        if (key === 'ArrowUp') dir = 'up';
        if (key === 'ArrowDown') dir = 'down';
        if (key === 'ArrowLeft') dir = 'left';
        if (key === 'ArrowRight') dir = 'right';

        if (dir) {
            this.moveQueue.push(dir);
            if (this.moveQueue.length > 3) this.moveQueue.shift();
        }
    }

    processMove(forcedDir) {
        if ((this.moveQueue.length === 0 && !forcedDir) || this.isProcessingMove || this.player.isDead) return;

        const dir = forcedDir || this.moveQueue.shift();
        if (!dir) return;

        this.isProcessingMove = true;
        this.player.direction = dir;
        this.player.isMoving = true;

        // Calculate target
        let targetX = this.player.x;
        let targetY = this.player.y;

        if (dir === 'up') targetY += 1;
        if (dir === 'down') targetY -= 1;
        if (dir === 'left') targetX -= 1;
        if (dir === 'right') targetX += 1;

        // Boundary checks
        if (targetX < -7) targetX = -7;
        if (targetX > 7) targetX = 7;
        if (targetY < this.cameraY - 2) targetY = this.player.y;

        this.player.x = targetX;
        this.player.y = targetY;

        // Update Score
        if (targetY > this.score) {
            this.score = targetY;
            while (this.lanes.length <= this.score + 15) {
                this.addLane(this.lanes.length - 5);
            }
        }

        // Reset move flag
        setTimeout(() => {
            this.isProcessingMove = false;
            this.player.isMoving = false;
        }, 100);
    }

    update(deltaTime) {
        this.time += deltaTime;
        this.processMove();

        // Lerp Camera
        const targetCamY = this.player.y - 3;
        this.cameraY += (targetCamY - this.cameraY) * 2 * deltaTime;

        // Lerp Player Render Coords
        const lerpSpeed = 15;
        this.player.renderX += (this.player.x - this.player.renderX) * lerpSpeed * deltaTime;
        this.player.renderY += (this.player.y - this.player.renderY) * lerpSpeed * deltaTime;

        const playerLane = this.lanes.find(l => l.y === this.player.y);
        let onLog = false;

        this.lanes.forEach(lane => {
            // Move entities
            lane.entities.forEach(entity => {
                entity.x += entity.speed * lane.direction * deltaTime;
                if (lane.direction === 1 && entity.x > 12) entity.x = -15;
                if (lane.direction === -1 && entity.x < -15) entity.x = 12;

                // Collision Detection
                if (lane.y === this.player.y && !this.player.isDead) {
                    // Precise hitboxes for improved voxel art
                    const pMargin = 0.3;
                    const pLeft = this.player.renderX + pMargin;
                    const pRight = this.player.renderX + 1 - pMargin;

                    const eMargin = 0.1;
                    const eLeft = entity.x + eMargin;
                    const eRight = entity.x + entity.width - eMargin;

                    if (pLeft < eRight && pRight > eLeft) {
                        switch (entity.type) {
                            case 'plane':
                                this.die('Sucked into jet engine');
                                break;
                            case 'car':
                            case 'truck':
                            case 'drone':
                            case 'suitcase_rolling':
                                this.die('Hit by airport traffic');
                                break;
                            case 'log':
                                onLog = true;
                                this.player.renderX += entity.speed * lane.direction * deltaTime;
                                this.player.x += entity.speed * lane.direction * deltaTime;
                                break;
                        }
                    }
                }
            });
        });

        // Check Water Death
        if (playerLane && playerLane.type === LaneType.WATER && !onLog && !this.player.isMoving && !this.player.isDead) {
            const pCenter = this.player.renderX + 0.5;
            const safe = playerLane.entities.some(e => pCenter > e.x && pCenter < e.x + e.width);
            if (!safe) {
                this.die('Lost in Baggage Handling');
            }
        }

        // Check Bounds Death
        if (Math.abs(this.player.x) > 8) {
            this.die('Missed the flight (Out of bounds)');
        }
    }

    die(cause) {
        if (this.isGameOver) return;
        this.player.isDead = true;
        this.isGameOver = true;
        this.deathCause = cause;
    }

    // --- EXQUISITE VOXEL RENDERING ENGINE ---

    draw(ctx) {
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        // Smooth Background Gradient
        const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
        gradient.addColorStop(0, this.theme.background);
        gradient.addColorStop(1, '#ecf0f1');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        ctx.save();

        const startY = Math.floor(this.cameraY - 5);
        const endY = Math.floor(this.cameraY + 15);
        // Draw from furthest to closest
        const visibleLanes = this.lanes.filter(l => l.y >= startY && l.y <= endY).sort((a, b) => b.y - a.y);

        visibleLanes.forEach(lane => {
            this.drawLane(ctx, lane);
        });

        this.drawPlayer(ctx);

        ctx.restore();
    }

    // A detailed 3D block with Top, Front, and Side faces
    drawVoxel(ctx, x, y, w, h, d, color) {
        // Lighting constants
        const topColor = adjustColor(color, 0.15); // Highlights
        const frontColor = color; // Base
        const sideColor = adjustColor(color, -0.2); // Shadow side
        const rightFaceWidth = d * 0.6; // Perspective shift

        // Front Face
        ctx.fillStyle = frontColor;
        ctx.fillRect(x, y - h, w, h);

        // Top Face
        ctx.fillStyle = topColor;
        ctx.beginPath();
        ctx.moveTo(x, y - h);
        ctx.lineTo(x + rightFaceWidth, y - h - d);
        ctx.lineTo(x + w + rightFaceWidth, y - h - d);
        ctx.lineTo(x + w, y - h);
        ctx.closePath();
        ctx.fill();

        // Right Face (Side)
        ctx.fillStyle = sideColor;
        ctx.beginPath();
        ctx.moveTo(x + w, y - h);
        ctx.lineTo(x + w + rightFaceWidth, y - h - d);
        ctx.lineTo(x + w + rightFaceWidth, y - d); // Bottom right perspective
        ctx.lineTo(x + w, y);
        ctx.closePath();
        ctx.fill();

        // Edge Highlight (Plastic Look)
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(x, y - h, w, 2);
    }

    // Simple shadow for floating or moving objects
    drawShadow(ctx, x, y, w) {
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.beginPath();
        ctx.ellipse(x + w / 2 + 2, y + 2, w / 2, 6, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    getScreenPos(worldX, worldY) {
        const screenX = RENDER_OFFSET_X + (worldX * TILE_SIZE);
        const screenY = RENDER_OFFSET_Y - ((worldY - this.cameraY) * TILE_SIZE);
        return { x: screenX, y: screenY };
    }

    drawLane(ctx, lane) {
        const { x, y } = this.getScreenPos(-8, lane.y);
        const laneHeight = TILE_SIZE;
        const laneWidth = 16 * TILE_SIZE;

        // Dynamic Floor Rendering
        if (lane.zone === 'terminal' || lane.type === LaneType.GRASS) {
            if (lane.type === LaneType.GRASS) {
                // Checkered Terminal Floor
                ctx.fillStyle = '#dfe6e9';
                ctx.fillRect(x, y - laneHeight, laneWidth, laneHeight);
                ctx.fillStyle = '#b2bec3';
                // Perspective Checkers
                for (let i = 0; i < 16; i++) {
                    if ((i + lane.y) % 2 === 0) {
                        // Draw flat rect on floor
                        ctx.fillRect(x + i * TILE_SIZE, y - laneHeight, TILE_SIZE, laneHeight);
                    }
                }
            } else {
                // Indoor Walkway
                ctx.fillStyle = '#636e72';
                ctx.fillRect(x, y - laneHeight, laneWidth, laneHeight);
                // Caution stripes
                ctx.fillStyle = '#f1c40f';
                for (let i = 0; i < 16 * 4; i += 2) {
                    ctx.fillRect(x + i * 10, y - laneHeight, 5, 4);
                    ctx.fillRect(x + i * 10, y - 4, 5, 4);
                }
            }
        }
        else if (lane.zone === 'baggage') {
            if (lane.type === LaneType.WATER) {
                // Conveyor Belt
                ctx.fillStyle = '#2d3436';
                ctx.fillRect(x, y - laneHeight, laneWidth, laneHeight);

                // Animated Rollers
                const offset = (this.time * 50) % 20;
                ctx.fillStyle = '#636e72';
                for (let i = 0; i < 16 * 3; i++) {
                    ctx.fillRect(x + i * 15 - offset, y - laneHeight + 2, 8, laneHeight - 4);
                }
                // Side Rails
                ctx.fillStyle = '#b2bec3';
                ctx.fillRect(x, y - laneHeight, laneWidth, 4);
                ctx.fillRect(x, y - 4, laneWidth, 4);
            } else {
                // Steel Floor
                ctx.fillStyle = '#bdc3c7';
                ctx.fillRect(x, y - laneHeight, laneWidth, laneHeight);
                ctx.fillStyle = '#7f8c8d';
                ctx.fillRect(x, y - laneHeight + 10, laneWidth, 2);
                ctx.fillRect(x, y - laneHeight + 30, laneWidth, 2);
            }
        }
        else { // RUNWAY
            if (lane.type === LaneType.ROAD) {
                ctx.fillStyle = '#2c3e50'; // Dark Asphalt
                ctx.fillRect(x, y - laneHeight, laneWidth, laneHeight);

                // Taxiway Markings
                ctx.fillStyle = '#f1c40f'; // Vivid Yellow
                ctx.beginPath();
                ctx.rect(x, y - (laneHeight / 2) - 1, laneWidth, 2);
                ctx.fill();

                // Runway Lights
                for (let i = 0; i < 16; i += 2) {
                    const mx = x + i * TILE_SIZE + 10;
                    ctx.fillStyle = '#3498db'; // Blue edge lights
                    ctx.fillRect(mx, y - laneHeight + 2, 4, 4);
                    ctx.fillRect(mx, y - 6, 4, 4);
                }
            } else {
                // Tarmac Grass
                ctx.fillStyle = '#27ae60';
                ctx.fillRect(x, y - laneHeight, laneWidth, laneHeight);
            }
        }

        // Decor
        lane.decorations.forEach(dec => {
            const dPos = this.getScreenPos(dec.x, lane.y);
            if (dec.type === 'plant') {
                this.drawVoxel(ctx, dPos.x + 15, dPos.y - 5, 15, 15, 15, '#e67e22'); // Pot
                this.drawVoxel(ctx, dPos.x + 10, dPos.y - 20, 25, 25, 25, '#2ecc71'); // Bush
            } else if (dec.type === 'bench') {
                this.drawVoxel(ctx, dPos.x + 5, dPos.y - 5, 30, 10, 15, '#34495e'); // Seat
                this.drawVoxel(ctx, dPos.x + 5, dPos.y - 20, 30, 15, 5, '#2c3e50'); // Back
            }
        });

        // Entities
        lane.entities.forEach(entity => {
            const ePos = this.getScreenPos(entity.x, lane.y);

            switch (entity.type) {
                case 'car':
                case 'truck':
                    this.drawServiceVehicle(ctx, ePos.x, ePos.y, entity.width * TILE_SIZE, lane.direction);
                    break;
                case 'plane':
                    this.drawAirliner(ctx, ePos.x, ePos.y, lane.direction);
                    break;
                case 'log':
                    this.drawCargoPallet(ctx, ePos.x, ePos.y, entity.width * TILE_SIZE);
                    break;
                default:
                    // Fallback for misc
                    this.drawVoxel(ctx, ePos.x, ePos.y, 30, 30, 30, '#e74c3c');
            }
        });
    }

    // --- DETAILED MODELS ---

    drawPlayer(ctx) {
        if (this.player.isDead) return;

        const { x, y } = this.getScreenPos(this.player.renderX, this.player.renderY);

        const bounce = this.player.isMoving ? Math.abs(Math.sin(this.time * 15)) * 8 : 0;
        const py = y - bounce;

        this.drawShadow(ctx, x, y, 30);

        // Pilot Uniform
        // Legs
        this.drawVoxel(ctx, x + 4, py, 10, 15, 10, '#2c3e50'); // Left Leg
        this.drawVoxel(ctx, x + 18, py, 10, 15, 10, '#2c3e50'); // Right Leg

        // Torso
        this.drawVoxel(ctx, x + 2, py - 15, 28, 20, 14, '#34495e'); // Jacket
        this.drawVoxel(ctx, x + 12, py - 15, 8, 18, 15, '#ecf0f1'); // Shirt
        this.drawVoxel(ctx, x + 14, py - 18, 4, 12, 16, '#2c3e50'); // Tie

        // Arms
        const armSwing = Math.sin(this.time * 20) * 5;
        this.drawVoxel(ctx, x - 6, py - 15 + (this.player.isMoving ? armSwing : 0), 8, 15, 8, '#34495e'); // L Arm
        this.drawVoxel(ctx, x + 30, py - 15 - (this.player.isMoving ? armSwing : 0), 8, 15, 8, '#34495e'); // R Arm

        // Head
        this.drawVoxel(ctx, x + 4, py - 35, 24, 22, 22, '#ffcd94');

        // Cap
        this.drawVoxel(ctx, x + 2, py - 52, 28, 8, 24, '#2c3e50'); // Base
        this.drawVoxel(ctx, x + 2, py - 52, 28, 4, 32, '#2c3e50'); // Visor
        this.drawVoxel(ctx, x + 12, py - 54, 8, 6, 23, '#f1c40f'); // Gold Badge

        // Sunglasses
        if (this.player.direction !== 'up') {
            this.drawVoxel(ctx, x + 6, py - 46, 20, 6, 23, '#111');
        }
    }

    drawServiceVehicle(ctx, x, y, w, dir) {
        // Airport Tug
        const chassisColor = '#f39c12'; // Safety Orange
        this.drawShadow(ctx, x, y, w);

        // Wheels
        this.drawVoxel(ctx, x + 5, y, 10, 10, 10, '#2d3436');
        this.drawVoxel(ctx, x + w - 15, y, 10, 10, 10, '#2d3436');

        // Low Profile Chassis
        this.drawVoxel(ctx, x, y - 5, w, 15, 20, chassisColor);

        // Bumpers
        this.drawVoxel(ctx, dir === 1 ? x + w - 5 : x, y - 5, 5, 15, 20, '#2d3436');

        // Cabin (Open air)
        const cabX = dir === 1 ? x + w - 40 : x + 10;
        this.drawVoxel(ctx, cabX, y - 20, 30, 25, 15, '#e67e22'); // Cab Frame
        this.drawVoxel(ctx, cabX + 5, y - 45, 20, 5, 10, '#2d3436'); // Roof
        this.drawVoxel(ctx, cabX + 5, y - 40, 20, 20, 8, '#3498db'); // Windshield tint

        // Flashing Light
        const blink = Math.sin(this.time * 15) > 0;
        this.drawVoxel(ctx, cabX + 10, y - 50, 10, 6, 10, blink ? '#ff9f43' : '#d35400');
    }

    drawCargoPallet(ctx, x, y, w) {
        // Metal Base
        this.drawVoxel(ctx, x, y, w, 8, 30, '#95a5a6');

        // Luggage Stack
        // Suitcase 1 (Blue)
        this.drawVoxel(ctx, x + 10, y - 8, 25, 15, 15, '#3498db');
        this.drawVoxel(ctx, x + 20, y - 8, 2, 15, 16, '#2980b9'); // Strap

        // Suitcase 2 (Red)
        if (w > 60) {
            this.drawVoxel(ctx, x + 40, y - 8, 20, 25, 12, '#e74c3c');
            this.drawVoxel(ctx, x + 48, y - 33, 4, 8, 4, '#333'); // Handle
        }

        // Suitcase 3 (Yellow on top)
        if (w > 80) {
            this.drawVoxel(ctx, x + 20, y - 23, 20, 12, 12, '#f1c40f');
        }
    }

    drawAirliner(ctx, x, y, dir) {
        const py = y - 40;
        const length = 160;

        this.drawShadow(ctx, x + 20, y, length - 40);

        // Fuselage (Main Body)
        this.drawVoxel(ctx, x, py, length, 35, 35, '#ecf0f1');

        // Windows Strip
        this.drawVoxel(ctx, x + 10, py - 20, length - 30, 5, 36, '#3498db');

        // Cockpit
        const noseX = dir === 1 ? x + length : x - 10;
        const noseOff = dir === 1 ? -5 : 5;
        this.drawVoxel(ctx, noseX + noseOff, py - 5, 15, 25, 25, '#ecf0f1'); // Nose cone
        this.drawVoxel(ctx, noseX, py - 20, 10, 10, 30, '#2c3e50'); // Windows

        // Wings (Swept back)
        // Since we don't have rotation, we stack voxels to simulate sweep
        const wingX = x + 40;
        this.drawVoxel(ctx, wingX, py - 5, 60, 5, 120, '#bdc3c7'); // Main wing span
        this.drawVoxel(ctx, wingX + 10, py - 5, 40, 6, 140, '#bdc3c7'); // Tips

        // Engines (Under wings)
        this.drawVoxel(ctx, wingX + 20, py + 10, 20, 15, 60, '#7f8c8d'); // Left Engine
        // Note: Right engine is hidden by perspective or fuselage in this view usually, 
        // but we draw one central-ish for style or assume it's visible.

        // Vertical Stabilizer (Tail)
        const tailX = dir === 1 ? x + 10 : x + length - 30;
        this.drawVoxel(ctx, tailX, py - 35, 30, 35, 10, '#e74c3c'); // Red Tail
        this.drawVoxel(ctx, tailX + 5, py - 60, 20, 5, 10, '#c0392b'); // Top

        // Horizontal Stabilizer
        this.drawVoxel(ctx, tailX, py - 10, 30, 5, 70, '#bdc3c7');
    }
}
