import { Request, Response } from 'express';
import { prisma } from '../utils/prisma';
import logger from '../utils/logger';

/**
 * Save a filter preset
 */
export const saveFilterPreset = async (req: Request, res: Response) => {
  try {
    const { name, description, filters, entityType } = req.body;
    const currentUserId = req.user!.userId;

    if (!name || !filters || !entityType) {
      return res.status(400).json({
        error: 'Name, filters, and entityType are required',
      });
    }

    // Check if preset name already exists for this user
    const existingPreset = await prisma.filterPreset.findFirst({
      where: {
        userId: currentUserId,
        name: name,
        entityType: entityType,
      },
    });

    if (existingPreset) {
      return res.status(400).json({
        error: 'A filter preset with this name already exists',
      });
    }

    const preset = await prisma.filterPreset.create({
      data: {
        name,
        description: description || '',
        filters: JSON.stringify(filters),
        entityType,
        userId: currentUserId,
        isPublic: false, // Default to private
      },
    });

    res.json({
      message: 'Filter preset saved successfully',
      preset: {
        id: preset.id,
        name: preset.name,
        description: preset.description,
        entityType: preset.entityType,
        filters: JSON.parse(preset.filters),
        createdAt: preset.createdAt,
      },
    });
  } catch (error) {
    logger.error('Save filter preset error:', error);
    res.status(500).json({
      error: 'Failed to save filter preset',
    });
  }
};

/**
 * Get user's filter presets
 */
export const getFilterPresets = async (req: Request, res: Response) => {
  try {
    const { entityType } = req.query;
    const currentUserId = req.user!.userId;

    const whereClause: any = {
      OR: [{ userId: currentUserId }, { isPublic: true }],
    };

    if (entityType) {
      whereClause.entityType = entityType;
    }

    const presets = await prisma.filterPreset.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      orderBy: [{ isPublic: 'desc' }, { createdAt: 'desc' }],
    });

    const formattedPresets = presets.map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      entityType: preset.entityType,
      filters: JSON.parse(preset.filters),
      isPublic: preset.isPublic,
      isOwner: preset.userId === currentUserId,
      createdBy: preset.user.fullName,
      createdAt: preset.createdAt,
    }));

    res.json({
      message: 'Filter presets retrieved successfully',
      presets: formattedPresets,
    });
  } catch (error) {
    logger.error('Get filter presets error:', error);
    res.status(500).json({
      error: 'Failed to retrieve filter presets',
    });
  }
};

/**
 * Update a filter preset
 */
export const updateFilterPreset = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, filters } = req.body;
    const currentUserId = req.user!.userId;

    // Check if preset exists and user owns it
    const existingPreset = await prisma.filterPreset.findFirst({
      where: {
        id: id,
        userId: currentUserId,
      },
    });

    if (!existingPreset) {
      return res.status(404).json({
        error: 'Filter preset not found or you do not have permission to edit it',
      });
    }

    const updatedPreset = await prisma.filterPreset.update({
      where: { id: id },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(filters && { filters: JSON.stringify(filters) }),
      },
    });

    res.json({
      message: 'Filter preset updated successfully',
      preset: {
        id: updatedPreset.id,
        name: updatedPreset.name,
        description: updatedPreset.description,
        entityType: updatedPreset.entityType,
        filters: JSON.parse(updatedPreset.filters),
        createdAt: updatedPreset.createdAt,
      },
    });
  } catch (error) {
    logger.error('Update filter preset error:', error);
    res.status(500).json({
      error: 'Failed to update filter preset',
    });
  }
};

/**
 * Delete a filter preset
 */
export const deleteFilterPreset = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const currentUserId = req.user!.userId;

    // Check if preset exists and user owns it
    const existingPreset = await prisma.filterPreset.findFirst({
      where: {
        id: id,
        userId: currentUserId,
      },
    });

    if (!existingPreset) {
      return res.status(404).json({
        error: 'Filter preset not found or you do not have permission to delete it',
      });
    }

    await prisma.filterPreset.delete({
      where: { id: id },
    });

    res.json({
      message: 'Filter preset deleted successfully',
    });
  } catch (error) {
    logger.error('Delete filter preset error:', error);
    res.status(500).json({
      error: 'Failed to delete filter preset',
    });
  }
};

// Helper functions to build filters
