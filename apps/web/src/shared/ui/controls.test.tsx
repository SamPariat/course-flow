import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Badge } from './badge';
import { ButtonLink } from './button';
import { Checkbox } from './checkbox';
import { SearchField } from './search-field';
import { Select } from './select';
import { TextInput } from './text-input';

describe('the form controls', () => {
  afterEach(cleanup);

  it('keeps the old classes on a text input, a select and a badge', () => {
    render(
      <>
        <TextInput aria-label="Name" />
        <Select
          aria-label="Subject"
          className="w-auto"
          value="all"
          options={[{ value: 'all', label: 'All' }]}
          onChange={vi.fn()}
        />
        <Badge tone="green">Active</Badge>
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Name' }).getAttribute('class')).toBe('field ');
    expect(screen.getByRole('combobox', { name: 'Subject' }).textContent).toBe('All');
    expect(screen.getByText('Active').getAttribute('class')).toContain('border-sprout-600/70');
  });

  it('has a small look that takes all of its box from the caller', () => {
    render(
      <Select
        look="small"
        aria-label="Status"
        className="h-6 px-1"
        value="a"
        options={[{ value: 'a', label: 'Not started' }]}
        onChange={vi.fn()}
      />,
    );
    const classes = screen.getByRole('combobox', { name: 'Status' }).className.split(' ');
    expect(classes).toContain('h-6');
    expect(classes).toContain('px-1');
    expect(classes).not.toContain('field');
    expect(classes).not.toContain('h-9');
  });

  it('names a tick box by its words', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Operating systems" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Operating systems' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('opens its list from the keyboard, takes a choice and gets the focus back', async () => {
    const onChange = vi.fn();
    const options = [
      { value: 'on', label: 'On' },
      { value: 'off', label: 'Off' },
    ];
    render(<Select aria-label="Value" value="" placeholder="Choose" options={options} onChange={onChange} />);
    const button = screen.getByRole('combobox', { name: 'Value' });
    expect(button.textContent).toBe('Choose');
    act(() => {
      button.focus();
    });
    fireEvent.keyDown(button, { key: 'Enter' });
    const off = await screen.findByRole('option', { name: 'Off' });
    act(() => {
      off.focus();
    });
    fireEvent.keyDown(off, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('off');
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('cannot be opened or ticked while disabled, and says when what it holds is wrong', () => {
    const onChange = vi.fn();
    render(
      <>
        <Select aria-label="Value" aria-invalid value="" options={[]} disabled onChange={onChange} />
        <Checkbox aria-label="Course" checked={false} disabled onChange={onChange} />
      </>,
    );
    const button = screen.getByRole('combobox', { name: 'Value' });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(button.getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Course' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('searches by what is typed', () => {
    const onChange = vi.fn();
    render(<SearchField label="Search people" value="" onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search people' }), { target: { value: 'ana' } });
    expect(onChange).toHaveBeenCalledWith('ana');
  });

  it('draws a link that looks like a button', () => {
    render(<ButtonLink href="/courses">Go</ButtonLink>);
    const link = screen.getByRole('link', { name: 'Go' });
    expect(link.getAttribute('href')).toBe('/courses');
    expect(link.getAttribute('class')).toContain('rounded-full');
  });
});
