export interface DeviceStatus {
	version: string;
	ip: string;
	mode: 'STA' | 'AP' | string;
	rssi: number;
	freeHeap: number;
	uptime: number;
	/** "X3"/"X4" on legacy builds, or a board name such as "xteink_x4_classic". */
	device: string;
}

export interface UploadResult {
	success: boolean;
	filename: string;
	response?: string;
}

export interface DeviceConfig {
	baseUrl: string;
	/** Upload the card into /.sleep/ (or /sleep/) and switch the sleep screen to Custom. */
	setAsSleepScreen: boolean;
	/** Pin this card as /sleep.bmp so the device stops rotating through other sleep images. */
	onlyLatestSleepImage: boolean;
}

export const defaultDeviceConfig: DeviceConfig = {
	baseUrl: 'http://crosspoint.local',
	setAsSleepScreen: true,
	onlyLatestSleepImage: false
};

export type ConnectionState = 'unknown' | 'checking' | 'connected' | 'disconnected' | 'unsupported';
